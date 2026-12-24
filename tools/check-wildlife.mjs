// Run with the same Playwright setup and optional file URL as check-renderer.mjs.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const base=process.argv[2]||'http://127.0.0.1:4196/';
const browser=await chromium.launch({channel:process.env.ELDERMERE_BROWSER||'chrome',headless:true,args:['--enable-gpu']});
try{
  for(const renderer of ['webgpu','webgl']){
    const page=await browser.newPage({viewport:{width:1280,height:800},offline:base.startsWith('file:')});
    const errors=[];
    // An offline module worker can fail silently because immediate encounters
    // also have a main-thread path. Require a real transferable coat here.
    await page.addInitScript(()=>{
      window.coatsPrepared=0;
      window.Worker=class extends Worker{
        constructor(url,options){
          super(url,options);
          if(options?.name==='Wildlife coats')this.addEventListener('message',({data})=>{
            if(data?.attributes?.position?.array?.length&&data?.index?.length)window.coatsPrepared++;
          });
        }
      };
    });
    page.on('pageerror',e=>errors.push(e.message.slice(0,500)));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500));});
    const frames=n=>page.evaluate(async n=>{for(let i=0;i<n;i++)await new Promise(requestAnimationFrame);},n);
    const click=sel=>page.locator(sel).evaluate(button=>button.click());
    const check=async (name,fov)=>{
      await frames(4);
      assert.deepEqual(errors,[]);
      assert.equal(await page.textContent('#place'),name);
      assert.equal(await page.inputValue('#fov'),String(fov));
    };
    await page.goto(base+'?strictGPU&cinematic&renderer='+renderer+'#showcase',{waitUntil:'domcontentloaded',timeout:120000});
    await page.waitForFunction(()=>!document.querySelector('#loading')||document.querySelector('#phase')?.style.whiteSpace==='pre-wrap',null,{timeout:120000});
    await check('Deer Pond',35);
    await page.waitForFunction(()=>window.coatsPrepared>0,null,{timeout:20000});
    await page.keyboard.press('m');
    await click('button[data-layer="animals"]');
    const names=['Red deer','Red fox','Wild rabbit','Wild boar','Red squirrel','Goat'];
    const counts=await page.locator('#animalViews small').allTextContents();
    assert.equal(counts.length,6);assert.ok(counts.every(n=>Number(n)>0));
    await click('#animalViews button:first-child');
    for(let i=0;i<6;i++){
      if(i)await click('#next');
      await check(names[i],39);
      await page.keyboard.press('v');
      await check(names[i],39);
    }
    await page.keyboard.press('m');
    await page.selectOption('#animalAngle','wide');
    await click('#animalViews button:nth-child(2)');
    await check('Red fox',58);
    await page.keyboard.press('m');
    await page.selectOption('#animalAngle','portrait');
    await click('#herdViews [value="herd"]');
    await check('Goat',58);
    for(const [key,name] of [['fireweed','Fireweed'],['bilberry','Bilberry Wood']]){
      await page.evaluate(k=>{location.hash=k;},key);
      await check(name,44);
    }
    await page.keyboard.press('Escape');
    await check('Crown Vale',58);
    for(const value of ['0','1','2','3']){
      await page.selectOption('#quality',value,{force:true});
      await page.evaluate(k=>{location.hash=k;},Number(value)%2?'squirrel':'rabbit');
      await check(Number(value)%2?'Red squirrel':'Wild rabbit',39);
    }
    await page.keyboard.press('c');
    await check('Deer Pond',35);
    console.log(renderer,counts.join(', '),'wildlife, lenses, flora, switching and return to Deer Pond passed.');
    await page.close();
  }
}finally{await browser.close();}
