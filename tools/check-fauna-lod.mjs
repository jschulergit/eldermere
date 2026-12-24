// Serve the source viewer locally. Run with the same Playwright setup as
// check-renderer.mjs. No test globals or forced camera enter the shipped app.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const base=process.argv[2]||'http://127.0.0.1:4196/';
const browser=await chromium.launch({channel:process.env.ELDERMERE_BROWSER||'chrome',headless:true,args:['--enable-gpu']});
try{
  for(const renderer of ['webgpu','webgl']){
    const page=await browser.newPage({viewport:{width:1180,height:720}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500));});
    await page.route('**/main.js',async route=>{
      const response=await route.fetch();
      const body=(await response.text()).replace('time.start();',
        'time.start();window.habitatTest={camera,scene,woodland};');
      await route.fulfill({response,body});
    });
    await page.goto(base+'?strictGPU&renderer='+renderer+'#castleshore',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.habitatTest,null,{timeout:90000});
    const results=await page.evaluate(()=>{
      const {woodland:w,camera:c,scene}=window.habitatTest;
      // A user flying into range should see the detailed skin on the first
      // frame, even if the browser never services a queued idle job.
      window.requestIdleCallback=()=>1;
      w.release();
      function approach(a,d,quality,fov=90){
        const y=a.y+a.spec.body*a.scale;
        c.position.set(a.x+Math.sqrt(d*d-1),y+1,a.z);
        c.lookAt(a.x,y,a.z);c.fov=fov;c.updateProjectionMatrix();
        w.update(c,0,15,9,quality,0,0);
      }
      function detailed(a){
        return scene.children.some(root=>root.visible&&Math.abs(root.position.x-a.x)<.001&&
          Math.abs(root.position.z-a.z)<.001&&root.children.some(m=>m.isSkinnedMesh&&
            m.name===a.species&&m.geometry.attributes.pelage));
      }
      const tenFeet=3.048,results=[];
      for(const [name,records] of Object.entries(w.byType)){
        const r=records.find(a=>a.variant==='male'&&!a.drinking);
        const a=w.life.visit(r);
        for(const quality of [0,1,2,3]){
          approach(a,tenFeet,quality);
          results.push({name,quality,ok:detailed(a)});
        }
      }
      const boar=w.life.visit(w.byType.boar.find(a=>a.variant==='male'&&a.group.roster.length>=4));
      const family=boar.group.members;
      // Leave the previous group before introducing more boars than the
      // three normal Performance slots. Separate the roots for inspection.
      approach(boar,75,0);
      family.forEach((b,i)=>{b.x=boar.x;b.z=boar.z+i*.65;b.y=boar.y;});
      approach(boar,tenFeet,0);
      const crowded=family.length>3&&family.every(detailed);
      approach(boar,7.9,0);
      const held=detailed(boar);
      approach(boar,75,0);
      const retired=!detailed(boar);
      approach(boar,9,0,30);
      return {results,crowded,held,retired,zoom:detailed(boar),free:!w.focus};
    });
    const {results:rows,...checks}=results;
    assert.equal(rows.length,24);
    assert.deepEqual(rows.filter(r=>!r.ok),[]);
    for(const [name,ok] of Object.entries(checks))assert.ok(ok,name);
    assert.deepEqual(errors,[]);
    console.log(renderer,'24 close approaches, crowded scene, retention, retirement and zoom passed');
    await page.close();
  }
}finally{await browser.close();}
