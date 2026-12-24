// Exercise a real hearth billboard against known surfaces. Only the test
// page overrides its position, diameter and opacity. Requires the source server.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const base=process.argv[2]||'http://127.0.0.1:4196/';
const browser=await chromium.launch({channel:process.env.ELDERMERE_BROWSER||'chrome',headless:true,args:['--enable-gpu']});
try{
  for(const renderer of ['webgpu','webgl']){
    const page=await browser.newPage({viewport:{width:960,height:640}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,450));});
    await page.route('**/main.js',async route=>{
      const response=await route.fetch();
      const body=(await response.text()).replace('time.start();',
        'time.start();window.smokeTest={land,camera,keep,scene};');
      await route.fulfill({response,body});
    });
    await page.goto(new URL('?night&strictGPU&cinematic&renderer='+renderer,base).href,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>!document.querySelector('#loading')||
      document.querySelector('#phase')?.style.whiteSpace==='pre-wrap',null,{timeout:100000});
    assert.deepEqual(errors,[]);
    const result=await page.evaluate(async()=>{
      const {land,camera,keep,scene}=window.smokeTest;
      document.querySelector('#animate').checked=false;
      const source=document.querySelector('#island'),canvas=document.createElement('canvas');
      canvas.width=source.width;canvas.height=source.height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const smoke=scene.getObjectByName('Hearth smoke'),g=smoke.geometry;
      smoke.frustumCulled=false;
      g.setDrawRange(0,1);
      const update=keep.update,pos=camera.position.clone();
      keep.update=(...args)=>{
        update(...args);
        smoke.material.opacity=.48;
        g.attributes.position.setXYZ(0,pos.x,pos.y,pos.z);
        g.attributes.diameter.setX(0,2);
        g.attributes.color.setXYZW(0,1,1,1,1);
      };
      async function read(on){
        smoke.visible=on;
        for(let i=0;i<10;i++)await new Promise(requestAnimationFrame);
        ctx.drawImage(source,0,0);
        return [-32,0,32].map(y=>{
          const a=ctx.getImageData(canvas.width/2-6,canvas.height/2+y-6,12,12).data;
          let sum=0;
          for(let k=0;k<a.length;k+=4)sum+=a[k];
          return sum/144;
        });
      }
      async function contrast(){
        const before=await read(false),after=await read(true);
        return after.map((c,i)=>+(c-before[i]).toFixed(1));
      }
      // The same puff overlaps open sky and the sea below the horizon.
      camera.position.set(0,20,1500);
      pos.set(0,20,1512);camera.lookAt(pos);
      const [sky,,sea]=await contrast();
      async function surface(x,y,z){
        camera.position.set(x,y+7,z+2);
        camera.lookAt(x,y,z);
        pos.set(x,y+1,z+2/7);
        const front=(await contrast())[1];
        pos.set(x,y-.25,z-.5/7);
        const behind=(await contrast())[1];
        return {front,behind};
      }
      const pond=land.ponds.find(p=>Math.abs(p.x+197.5)<1&&Math.abs(p.z-788.75)<1);
      return {sky,sea,ocean:await surface(0,0,1500),pond:await surface(pond.x,pond.level,pond.z),
        ground:await surface(100,land.heightAt(100,100),100)};
    });
    console.log(renderer,result);
    assert.deepEqual(errors,[]);
    assert.ok(result.sky>3&&result.sea>3,'Smoke cut at the horizon');
    for(const [name,pair] of Object.entries(result).slice(2)){
      assert.ok(pair.front>3,name+' covered foreground smoke');
      assert.ok(Math.abs(pair.behind)<2,name+' failed to occlude smoke');
    }
    await page.close();
  }
}finally{await browser.close();}
