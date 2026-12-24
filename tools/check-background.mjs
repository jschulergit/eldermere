// Use the same Playwright setup as check-renderer.mjs. Simulate a browser
// withholding RAF so this also works in headless Chrome with all tabs visible.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const base=process.argv[2]||'http://127.0.0.1:4196/';
const browser=await chromium.launch({channel:process.env.ELDERMERE_BROWSER||'chrome',headless:true,args:['--enable-gpu']});
try{
  for(const renderer of ['webgpu','webgl']){
    const page=await browser.newPage({viewport:{width:960,height:600},offline:base.startsWith('file:')});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300));});
    await page.addInitScript(switchDuringLoad=>{
      // Start WebGL behind another window. For WebGPU switch tabs while
      // waiting for the very first progress paint, without firing blur first.
      const state=window.audit={focused:switchDuringLoad,hidden:false,requested:0};
      Object.defineProperty(document,'hidden',{get:()=>state.hidden});
      document.hasFocus=()=>state.focused;
      const raf=window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame=fn=>{
        state.requested++;
        if(switchDuringLoad&&state.requested===1){
          queueMicrotask(()=>{
            state.focused=false;state.hidden=true;
            document.dispatchEvent(new Event('visibilitychange'));
          });
          return 0;
        }
        return state.hidden?0:raf(fn);
      };
    },renderer==='webgpu');
    await page.goto(base+'?strictGPU&auto&renderer='+renderer+'#castleshore',
      {waitUntil:'domcontentloaded',timeout:120000});
    await page.waitForFunction(()=>!document.querySelector('#loading')||
      document.querySelector('#phase')?.style.whiteSpace==='pre-wrap',null,{polling:100,timeout:120000});
    assert.deepEqual(errors,[]);
    const before=await page.evaluate(()=>{
      if(!document.body.classList.contains('suspended'))throw Error('Background loop is active');
      if(document.querySelector('#place').textContent!=='Castle Shore')throw Error('Wrong starting view');
      audit.hidden=false;
      document.dispatchEvent(new Event('visibilitychange'));
      return audit.requested;
    });
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(()=>audit.requested),before);
    // Inspect the composited image. A WebGL drawing buffer may already have
    // been discarded, and the controls alone could make a black frame pass.
    await page.addStyleTag({content:'body > :not(#island){visibility:hidden!important}'});
    const png=await page.screenshot();
    const range=await page.evaluate(async data=>{
      const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
      const ctx=new OffscreenCanvas(64,40).getContext('2d');
      ctx.drawImage(img,0,0,64,40);
      const rgba=ctx.getImageData(0,0,64,40).data;
      let min=255,max=0;
      for(let i=1;i<rgba.length;i+=4){min=Math.min(min,rgba[i]);max=Math.max(max,rgba[i]);}
      return max-min;
    },png.toString('base64'));
    assert.ok(range>40,'No visible landscape on the paused canvas, green range '+range);
    await page.evaluate(()=>{audit.focused=true;window.dispatchEvent(new Event('focus'));});
    await page.waitForFunction(n=>audit.requested>n+3&&!document.body.classList.contains('suspended'),before,{polling:100});
    assert.deepEqual(errors,[]);
    console.log(renderer,'background load, visible paused landscape and resume passed. Green range',range);
    await page.close();
  }
}finally{await browser.close();}
