// Requires the local source server and the same Playwright setup as check-renderer.mjs.
// Turn past the point where Deer Pond enters the left edge of the camera.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const base=process.argv[2]||'http://127.0.0.1:4196/';
const browser=await chromium.launch({channel:process.env.ELDERMERE_BROWSER||'chrome',
  headless:true,args:['--enable-gpu']});
try{
  const page=await browser.newPage({viewport:{width:1668,height:954}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500));});
  await page.route('**/main.js',async route=>{
    const response=await route.fetch();
    const body=(await response.text()).replace('time.start();',
      'time.start();window.longwaterCamera=camera;document.querySelector("#animate").checked=false;');
    await route.fulfill({response,body});
  });
  await page.goto(new URL('?night&strictGPU&renderer=webgpu&cinematic',base).href,
    {waitUntil:'domcontentloaded',timeout:120000});
  await page.waitForFunction(()=>!document.querySelector('#loading')||
    document.querySelector('#phase')?.style.whiteSpace==='pre-wrap',null,{timeout:120000});
  assert.deepEqual(errors,[]);
  const samples=await page.evaluate(async()=>{
    const camera=window.longwaterCamera,source=document.querySelector('#island');
    if(!camera||!source.getContext('webgpu'))throw Error('Expected the native WebGPU viewer');
    const {bridges}=await import('./routes.js');
    const bridge=bridges.find(b=>b.name==='Longwater');
    const canvas=document.createElement('canvas');
    canvas.width=source.width;canvas.height=source.height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    // Measure in reflected world space. The middle three piers and the
    // open arches on each side move across the screen as the camera turns.
    const point=camera.position.clone();
    function blue(bay){
      const along=bay*bridge.length/8;
      point.set(bridge.x+along*Math.sin(bridge.yaw),-3.5,bridge.z+along*Math.cos(bridge.yaw)).project(camera);
      const x=Math.round(.5*(1+point.x)*canvas.width),y=Math.round(.5*(1-point.y)*canvas.height);
      const {data}=ctx.getImageData(x-6,y-4,13,9);
      let sum=0;
      for(let i=2;i<data.length;i+=4)sum+=data[i];
      return sum/(13*9);
    }
    const results=[];
    camera.position.set(-169.04,47.32,796.86);
    for(const heading of [-11,-12,-18,-12,-11]){
      camera.rotation.set(-17.49*Math.PI/180,-heading*Math.PI/180,0,'YXZ');
      for(let i=0;i<10;i++)await new Promise(requestAnimationFrame);
      ctx.drawImage(source,0,0);
      let contrast=0;
      for(const pier of [-1,0,1])contrast+=(blue(pier-.5)+blue(pier+.5))*.5-blue(pier);
      results.push({heading,contrast:+(contrast/3).toFixed(2)});
    }
    return results;
  });
  assert.deepEqual(errors,[]);
  console.table(samples);
  // The old plane switch dropped this contrast from about 24 to below 1.
  const values=samples.map(s=>s.contrast);
  assert.ok(Math.min(...values)>10,'Longwater reflections disappeared below the arches');
  assert.ok(Math.max(...values)-Math.min(...values)<8,'Longwater reflection contrast jumped during rotation');
}finally{await browser.close();}
