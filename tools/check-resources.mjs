// Local source server only. The browser overrides stay inside the test page.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const base=process.argv[2]||'http://127.0.0.1:4196/';
const asset=new URL('assets-ktx/pelage.jpg.ktx2',base);
const head=await fetch(asset,{method:'HEAD'}),etag=head.headers.get('etag');
assert.equal(head.status,200);
assert.ok(etag,'Restart server.mjs to pick up the cache validators');
const unchanged=await fetch(asset,{headers:{'If-None-Match':etag}});
assert.equal(unchanged.status,304);
assert.equal((await unchanged.arrayBuffer()).byteLength,0);
assert.equal((await fetch(asset,{method:'HEAD',headers:{'If-None-Match':'"old"'}})).status,200);

const browser=await chromium.launch({channel:process.env.ELDERMERE_BROWSER||'chrome',headless:true,args:['--enable-gpu']});
try{
  const page=await browser.newPage({viewport:{width:1160,height:740}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500));});
  const frames=n=>page.evaluate(async n=>{for(let i=0;i<n;i++)await new Promise(requestAnimationFrame);},n);
  await page.addInitScript(()=>{
    const audit=window.audit={timers:0,shadows:0,flags:0,view:[],instanceBytes:0};
    function count(proto,key,watch){
      const original=proto[key];
      proto[key]=function(...args){watch(...args);return original.apply(this,args);};
    }
    count(WebGL2RenderingContext.prototype,'beginQuery',()=>audit.timers++);
    if(!window.GPUQueue)return;
    count(GPUCommandEncoder.prototype,'resolveQuerySet',()=>audit.timers++);
    count(GPUDevice.prototype,'createTexture',d=>{
      if(d.label?.startsWith('Sun visibility '))audit.shadows++;
    });
    count(GPUDevice.prototype,'createBuffer',d=>{
      if(['Gilded standard','Harbour pennant'].includes(d.label))audit.flags++;
    });
    count(GPUQueue.prototype,'writeBuffer',(b,off,data,start=0,n)=>{
      if(b.label==='Terrain clipmap parameters')audit.table=new Int32Array(data.buffer,16).slice();
      if(b.label==='Instance transforms')audit.instanceBytes+=n===undefined?data.byteLength-start*4:n*4;
      if(b.label==='Shared frame data'){
        audit.view.push([data[96],data[148]]);
        if(audit.view.length>30)audit.view.shift();
      }
    });
  });
  await page.route('**/main.js',async route=>{
    const response=await route.fetch();
    const body=(await response.text()).replace('time.start();',
      'time.start();window.lab={native,camera,land,scene,woodland,ground,renderer};');
    await route.fulfill({response,body});
  });
  async function ready(api){
    await page.waitForFunction(()=>!document.getElementById('loading')||
      document.querySelector('#phase')?.style.whiteSpace==='pre-wrap',null,{timeout:120000});
    assert.deepEqual(errors,[]);
    assert.equal(await page.evaluate(()=>!!lab.native),api==='webgpu');
  }
  async function checkTimers(){
    assert.equal(await page.evaluate(()=>audit.timers),0);
    await page.keyboard.press('F8');
    await page.waitForFunction(()=>Number(document.querySelector('#performance').dataset.samples)>1);
    await page.keyboard.press('F8');
    const paused=await page.evaluate(()=>[audit.timers,document.querySelector('#passTimes').textContent]);
    await frames(18);
    assert.deepEqual(await page.evaluate(()=>[audit.timers,document.querySelector('#passTimes').textContent]),paused);
  }
  await page.goto(new URL('?strictGPU&renderer=webgpu&cinematic#boar',base).href,{waitUntil:'domcontentloaded'});
  await ready('webgpu');
  await checkTimers();
  await page.evaluate(()=>{
    document.querySelector('#animate').checked=false;
    const key={code:'ArrowRight'};
    dispatchEvent(new KeyboardEvent('keydown',key));dispatchEvent(new KeyboardEvent('keyup',key));
  });
  await frames(3);
  const clips=await page.evaluate(()=>audit.view);
  assert.ok(clips.some(([near,last])=>near>.1&&Math.abs(last-.046)<.0001));
  assert.ok(clips.slice(1).every(([,last],i)=>clips[i][0]===last));
  assert.equal(new URL(page.url()).hash,'');
  await page.keyboard.press('Escape');
  assert.equal(await page.textContent('#place'),'Crown Vale');
  assert.equal(new URL(page.url()).hash,'');
  const checks=await page.evaluate(()=>{
    const {land,scene,native}=lab;
    let legacy=0;scene.traverse(o=>{if(o.geometry?.attributes.bank)legacy++;});
    return {legacy,height:!!land.heightMap,...native.stats.materials()};
  });
  assert.equal(checks.legacy,0);assert.equal(checks.height,false);
  if(checks.compressedMB>0)assert.ok(checks.retiredMipMB>0);
  console.log('Native materials',checks);
  const shadows=await page.evaluate(()=>audit.shadows);
  await page.setViewportSize({width:1013,height:577});
  await frames(6);assert.equal(await page.evaluate(()=>audit.shadows),shadows);
  const lost=await page.evaluate(async()=>{
    const {land,camera}=lab,misses=[];
    for(const [x,z] of [[-197,781],[-37,781],[-197,781],[100,100],[260,100],[100,100]]){
      camera.position.set(x,land.heightAt(x,z)+2,z);
      for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);
      const sc=land.relief;
      let count=0;
      for(const [key,page] of sc.pages){
        const j=Math.floor((key+512)/1024),i=key-j*1024;
        if(Math.hypot(Math.max(0,Math.abs(x-i*10-5)-5),Math.max(0,Math.abs(z-j*10-5)-5))>=30)continue;
        count++;
        const idx=((j&15)*16+(i&15))*4,t=audit.table;
        if(t[idx]!==i||t[idx+1]!==j||t[idx+2]!==page.layer+1)misses.push([x,z,i,j]);
      }
      if(count<30)throw Error('Missing terrain pages');
    }
    return misses;
  });
  assert.deepEqual(lost,[]);
  await page.evaluate(()=>{location.hash='castleshore';});
  await frames(22);
  const uploads=await page.evaluate(async()=>{
    const f=lab.scene.getObjectByName('Gilded standard');
    const start=f.geometry.attributes.position.version;
    audit.flags=audit.instanceBytes=0;
    for(let i=0;i<12;i++)await new Promise(requestAnimationFrame);
    const changed=f.geometry.attributes.position.version-start;
    document.querySelector('#animate').checked=true;
    for(let i=0;i<12;i++)await new Promise(requestAnimationFrame);
    return {changed,recreated:audit.flags,bytes:audit.instanceBytes/24};
  });
  assert.equal(uploads.changed,0);assert.equal(uploads.recreated,0);
  assert.ok(uploads.bytes<3*1024*1024,JSON.stringify(uploads));
  console.log('No stale relief or projection, stable flags and shadows, instance uploads',uploads);
  await page.evaluate(()=>{const q=document.querySelector('#quality');q.value='1';q.onchange();});
  await page.keyboard.press('ArrowRight');await frames(3);
  const pose=await page.evaluate(()=>lab.camera.position.toArray());
  await page.click('[data-panel=options]');
  await Promise.all([page.waitForURL('**/*renderer=webgl*',{timeout:60000}),page.selectOption('#rendererMode','webgl')]);
  await ready('webgl');
  assert.equal(await page.inputValue('#quality'),'1');
  assert.equal(await page.textContent('#place'),'Free flight');
  assert.ok(await page.evaluate(pose=>lab.camera.position.toArray().every((x,i)=>Math.abs(x-pose[i])<.001),pose));
  await checkTimers();
  await page.evaluate(()=>{location.hash='boar';});
  await page.waitForFunction(()=>document.querySelector('#place').textContent==='Wild boar');
  await page.keyboard.press('Escape');
  assert.equal(new URL(page.url()).hash,'');
  assert.equal(await page.textContent('#place'),'Crown Vale');
  assert.deepEqual(errors,[]);
  console.log('Server cache, hidden timing, camera reset and renderer handoff passed.');
}finally{await browser.close();}
