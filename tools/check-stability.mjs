// Run with the same local server and Playwright setup as check-renderer.mjs.
// Freeze animation but leave the renderer running. Repeated subpixel shifts
// should never move distant silhouettes or flash reflected window lights.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const base=process.argv[2]||'http://127.0.0.1:4196/';
const browser=await chromium.launch({channel:process.env.ELDERMERE_BROWSER||'chrome',
  headless:true,args:['--enable-gpu']});
try{
  for(const renderer of ['webgpu','webgl']){
    const page=await browser.newPage({viewport:{width:1280,height:992},offline:base.startsWith('file:')});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,600));});
    await page.goto(base+'?strictGPU&cinematic&renderer='+renderer+'#castleshore',
      {waitUntil:'domcontentloaded',timeout:120000});
    await page.waitForFunction(()=>!document.querySelector('#loading')||document.querySelector('#phase')?.style.whiteSpace==='pre-wrap',null,{timeout:120000});
    assert.deepEqual(errors,[]);
    assert.equal(await page.textContent('#place'),'Castle Shore');
    for(const hour of [16,0]){
      const stats=await page.evaluate(async hour=>{
        document.querySelector('#animate').checked=false;
        const time=document.querySelector('#timeOfDay');
        time.value=hour*60;time.oninput();
        const source=document.querySelector('#island');
        const canvas=document.createElement('canvas');
        canvas.width=source.width;canvas.height=source.height;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        const regions={castle:[482,175,290,237],trees:[340,420,596,180],water:[336,744,580,230]};
        const stats={},last={};
        for(const key in regions)stats[key]={changed:0,range:0};
        for(let i=0;i<32;i++)await new Promise(requestAnimationFrame);
        for(let i=0;i<17;i++){
          await new Promise(requestAnimationFrame);
          ctx.drawImage(source,0,0);
          for(const [key,box] of Object.entries(regions)){
            const {data}=ctx.getImageData(...box);
            let lo=255,hi=0,changed=0;
            for(let j=0;j<data.length;j+=4){
              lo=Math.min(lo,data[j]);hi=Math.max(hi,data[j]);
              if(i&&Math.abs(data[j]-last[key][j])>=10)changed++;
            }
            stats[key].range=Math.max(stats[key].range,hi-lo);
            stats[key].changed+=changed/(16*box[2]*box[3]);
            last[key]=data;
          }
        }
        return stats;
      },hour);
      console.log(renderer,hour,stats);
      for(const [key,{changed,range}] of Object.entries(stats)){
        assert.ok(range>5,key+' had no visible detail');
        assert.ok(changed<.002,key+' changed with motion paused');
      }
    }
    assert.deepEqual(errors,[]);
    await page.close();
  }
}finally{await browser.close();}
