// WebGPU tree coverage check for the local development server. The page
// overrides exist only inside this test's isolated browser context.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const base=process.argv[2]||'http://127.0.0.1:4196/';
const targets={
  oak:[-1090.63586,405.56262,-Math.SQRT1_2,Math.SQRT1_2],
  gold:[-992.58344,971.37653,1,0],
  pine:[-669.22504,-967.66785,0,-1]
};
const browser=await chromium.launch({channel:process.env.ELDERMERE_BROWSER||'chrome',headless:true,args:['--enable-gpu']});
async function test(type,[x,z,ax,az]){
  const p=await browser.newPage({viewport:{width:360,height:360}});
  const errors=[];
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500));});
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/main.js',async route=>{
    const r=await route.fetch();
    const src=(await r.text()).replace('await stage(86,','window.treeProbe={trees,land,camera,refresh};await stage(86,')
      .replace('const trees=createForest(scene,land.trees,!!gpu);','const trees=createForest(scene,land.trees.filter(t=>Math.hypot(t.x-('+x+'),t.z-('+z+'))<0.1),!!gpu);');
    await route.fulfill({response:r,body:src});
  });
  // Tag surviving fragments in the HDR alpha channel after the production
  // alpha test and LOD discard. Depth tests and surface visibility are real.
  await p.route('**/gpuScene.js',async route=>{
    const r=await route.fetch();
    const src=(await r.text()).replace('if(s.kind==14u){','if(tree||s.kind==2u){return Output(vec4f(1.,0.,1.,select(15.,16.,s.kind==2u)),velocity(s.currentClip,s.oldClip));} if(s.kind==14u){');
    await route.fulfill({response:r,body:src});
  });
  // Display one unfiltered main-scene texel per canvas pixel. Bypass
  // fog, AA, exposure, reconstruction and lens blur in the capture only.
  await p.route('**/gpuPost.js',async route=>{
    const r=await route.fetch();
    const maskShader=`fullscreen+\`
      @group(1) @binding(0) var source:texture_2d<f32>;
      @fragment fn fs(@builtin(position) at:vec4f)->@location(0) vec4f{
        let tag=textureLoad(source,vec2i(at.xy),0).a;
        return vec4f(select(0.,1.,tag==15.),select(0.,1.,tag==16.),select(0.,1.,tag==15.||tag==16.),1.);
      }\``;
    const src=(await r.text()).replace(',display,[',','+maskShader+',[')
      // Scene radiance occupies this frame's history slot until resolve.
      .replace("draw('Temporal resolve'", "if(false)draw('Temporal resolve'");
    await route.fulfill({response:r,body:src});
  });
  await p.goto(new URL('?cinematic&strictGPU&renderer=webgpu',base).href,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>!document.querySelector('#loading')||document.querySelector('#phase')?.style.whiteSpace==='pre-wrap',null,{timeout:90000});
  assert.deepEqual(errors,[]);
  await p.keyboard.press('h');
  await p.addStyleTag({content:'.hud {display:none !important}'});
  const info=await p.evaluate(async({x,z})=>{
    const {trees,land}=window.treeProbe;
    const t=land.trees.find(t=>Math.hypot(t.x-x,t.z-z)<.1);
    document.querySelector('#animate').checked=false;
    for(let i=0;i<20 && trees.reach<1.3199;i++)await new Promise(requestAnimationFrame);
    const {seed,h,y}=t,f=seed*343.884%1;
    const near=Math.min(112,h*5.75)*(.84+.32*f),mid=Math.min(267,h*16.7)*(.84+.32*f);
    const stem=Math.min(near*.54,Math.max(12,Math.min(26,h*1.47)));
    return {x,z,h,y:y+.5*h,distances:[stem,near,mid].map(d=>d*trees.reach),engine:document.querySelector('#engine').textContent};
  },{x,z});
  assert.match(info.engine,/^WebGPU/);
  const ratios=[.81,.94,1,1.06,1.19];
  for(const [j,dist] of info.distances.entries()){
    const counts=[],impostors=[];
    for(const r of ratios){
      const d=dist*r;
      await p.evaluate(async ({d,info,ax,az,span})=>{
        const {camera,refresh}=window.treeProbe,{x,y,z,h}=info;
        camera.position.set(x+ax*d,y,z+az*d);
        camera.fov=2*Math.atan(span*h/d)*180/Math.PI;
        camera.lookAt(x,y,z);camera.updateProjectionMatrix();refresh();
        for(let k=0;k<9;k++)await new Promise(requestAnimationFrame);
      },{info,d,ax,az,span:.8});
      const frame=await p.screenshot({timeout:15000});
      const [pixels,sprites]=await p.evaluate(async image=>{
        const bytes=Uint8Array.from(atob(image),c=>c.charCodeAt(0));
        const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
        const canvas=new OffscreenCanvas(bitmap.width,bitmap.height);
        const ctx=canvas.getContext('2d');
        ctx.drawImage(bitmap,0,0);
        bitmap.close();
        const {data}=ctx.getImageData(0,0,canvas.width,canvas.height);
        let count=0,far=0;
        for(let i=0;i<data.length;i+=4){
          const r=data[i],g=data[i+1],b=data[i+2];
          if((b!==0&&b!==255)||r+g!==b)throw Error('Nonbinary tree mask');
          count+=b/255;far+=g/255;
        }
        return [count,far];
      },frame.toString('base64'));
      assert.ok(pixels>0,'Target tree disappeared');
      counts.push(pixels);impostors.push(sprites);
    }
    const ratio=counts[2]/((counts[0]+counts[4])*.5);
    console.log(type,['stem','branches','horizon'][j],counts,'midpoint ratio',ratio.toFixed(3));
    assert.ok(Math.abs(ratio-1)<.04,'Missing or doubled tree silhouette');
    if(j===2){
      assert.equal(impostors[0],0);
      assert.equal(impostors.at(-1),counts.at(-1));
      assert.ok(impostors.every((n,i)=>!i||n>impostors[i-1]),'Distant sprite coverage stalled');
      assert.ok(Math.abs(impostors[2]/counts.at(-1)-.5)<.04,'Unexpected far contribution at midpoint');
    }
  }
  assert.deepEqual(errors,[]);
  await p.close();
}
try{
  for(const [name,point] of Object.entries(targets))await test(name,point);
}finally{await browser.close()}
