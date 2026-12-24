// Optional integration check. Requires playwright-core and an installed Chrome
// or Edge browser. Run with the local viewer server already running.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
const base=process.argv[2]||'http://127.0.0.1:4196/';
const channel=process.env.ELDERMERE_BROWSER||'chrome';
const browser=await chromium.launch({channel,headless:true,args:['--enable-gpu']});
const errors=[];
async function open(url,{fallback=false}={}){
  const page=await browser.newPage({viewport:{width:1920,height:1080},offline:base.startsWith('file:')});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,600));});
  if(fallback)await page.addInitScript(()=>Object.defineProperty(navigator,'gpu',{value:undefined}));
  await page.goto(new URL(url,base).href,{waitUntil:'domcontentloaded',timeout:120000});
  await ready(page);
  return page;
}
async function ready(page){
  await page.waitForFunction(()=>!document.getElementById('loading')||document.querySelector('#phase')?.style.whiteSpace==='pre-wrap',null,{timeout:120000});
  assert.deepEqual(errors,[]);
  await page.waitForFunction(()=>document.getElementById('performance').dataset.samples>1,null,{timeout:15000});
}
async function values(page){
  return page.locator('#passTimes').evaluate(dl=>Object.fromEntries([...dl.querySelectorAll('dt')].map(t=>[t.textContent,t.nextElementSibling.textContent])));
}
async function profile(page,backend){
  const title=await page.textContent('#perfTitle');
  assert.ok(title.startsWith(backend),title);
  console.log(await page.textContent('#engine'),await page.textContent('#perfMode'));
  const stats=await values(page);
  assert.ok(stats['Pass sum']&&Number.isFinite(parseFloat(stats['Pass sum'])));
  assert.ok(stats['Temporal resolve']&&stats['Lens and tone curve']);
  console.table(stats);
  return stats;
}
try{
  const page=await open('?renderer=webgpu&strictGPU&vt=48&stats#showcase');
  assert.equal(await page.locator('#quality').inputValue(),'3');
  assert.equal(await page.evaluate(()=>!!document.querySelector('#island').getContext('webgpu')),true);
  const sample=await page.evaluate(async()=>{
    const times=[];
    while(!times.length||times.at(-1)-times[0]<5000)times.push(await new Promise(requestAnimationFrame));
    const ms=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);
    return {frames:ms.length,fps:1000*ms.length/(times.at(-1)-times[0]),medianFrameMs:ms[ms.length>>1],p95FrameMs:ms[Math.floor(ms.length*.95)]};
  });
  console.log('Five second browser frame sample at Deer Pond',sample);
  const stats=await profile(page,'WebGPU');
  for(const pass of ['Scene culling','Terrain LOD and pages','Meadow','Vegetation placement','Water reflections','Sun shadows','Valley shadows','Horizon shadows','Depth pyramid','Trails and effects'])assert.ok(stats[pass],pass);
  assert.equal(stats.Viewport,'1920 × 1080');
  assert.equal(stats['Page budget'],'48 MiB');
  await page.keyboard.press('F8');
  assert.ok(await page.locator('#performance').isHidden());
  await page.keyboard.press('F8');
  await page.click('[data-panel=options]');
  for(const budget of [16,128,32,48]){
    await page.selectOption('#vtBudget',String(budget));
    await page.waitForFunction(value=>document.getElementById('passTimes').textContent.includes('Page budget'+value+' MiB'),budget);
    const counts=(await values(page))['Terrain pages'].split(' / ').map(Number);
    assert.equal(counts[1],budget*8);assert.ok(counts[0]>0&&counts[0]<=counts[1]);
  }
  await page.click('#close');
  await page.setViewportSize({width:1013,height:577});
  await page.evaluate(()=>{location.hash='saltlights';});
  await page.waitForFunction(()=>document.getElementById('place').textContent==='Salt Lights');
  await page.keyboard.press('n');
  const cruise=await page.inputValue('#speed');
  await page.mouse.move(485,285);
  await page.mouse.down({button:'right'});
  try{
    await page.waitForFunction(()=>document.getElementById('place').textContent==='Free flight',null,{timeout:5000});
    await page.mouse.move(530,260);
    await page.waitForTimeout(300);
  }finally{await page.mouse.up({button:'right'});}
  assert.equal(await page.inputValue('#speed'),cruise);
  await page.keyboard.press('n');
  await page.evaluate(()=>{location.hash='sailboat';});
  await page.waitForFunction(()=>document.getElementById('place').textContent==='Harbour Lights');
  for(const key of ['n','7','9','6','n','Escape','p']){
    await page.keyboard.press(key);
    await page.waitForTimeout(300);
  }
  assert.ok(await page.isChecked('#paths'));
  await page.click('#stagView');
  assert.equal(await page.getAttribute('#stagView','aria-pressed'),'true');
  assert.equal(await page.inputValue('#fov'),'35');
  assert.equal(await page.inputValue('#quality'),'3');
  assert.ok(!await page.isChecked('#paths'));
  await page.keyboard.press('v');
  assert.equal(await page.inputValue('#animalAngle'),'portrait');
  assert.equal(await page.inputValue('#fov'),'39');
  assert.equal(await page.getAttribute('#stagView','aria-pressed'),'false');
  await page.keyboard.press('1');
  assert.equal(await page.inputValue('#fov'),'58');
  await page.keyboard.press('c');
  assert.equal(await page.textContent('#place'),'Deer Pond');
  assert.ok(page.url().endsWith('#showcase'));
  const entered=await page.evaluate(()=>{window.dispatchEvent(new Event('blur'));return document.body.classList.contains('suspended');});
  assert.ok(entered);
  const before=await page.getAttribute('#performance','data-samples');
  await page.waitForTimeout(850);
  assert.equal(await page.getAttribute('#performance','data-samples'),before);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(old=>document.getElementById('performance').dataset.samples!==old,before);
  assert.deepEqual(errors,[]);
  await page.click('[data-panel=options]');
  await Promise.all([page.waitForURL('**/*renderer=webgl*',{timeout:60000}),page.selectOption('#rendererMode','webgl')]);
  await ready(page);
  await profile(page,'WebGL 2');
  assert.ok(await page.locator('#vtBudget').isDisabled());
  await page.close();
  const fallback=await open('?stats&textures=source#showcase',{fallback:true});
  await profile(fallback,'WebGL 2');
  assert.match(await fallback.textContent('#engine'),/Original maps/);
  await fallback.close();
  assert.deepEqual(errors,[]);
  console.log('Native, compatibility, source-texture, pause, resize and page-budget checks passed.');
}finally{await browser.close();}
