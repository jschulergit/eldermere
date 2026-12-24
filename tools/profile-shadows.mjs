// Opt-in GPU timestamp comparison, run against the local development server.
// node tools/profile-shadows.mjs [baseURL] [view]
// All shader overrides are scoped to this Playwright page. Isolating categories
// adds depth-store/load boundaries, so these times are diagnostic, not frame cost.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const base=process.argv[2]||'http://127.0.0.1:4196/';
const view=process.argv[3]||'showcase';
const browser=await chromium.launch({channel:process.env.ELDERMERE_BROWSER||'chrome',headless:true,args:['--enable-gpu']});
try{
  const p=await browser.newPage({viewport:{width:1920,height:1080}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error'||/validation error/i.test(m.text()))errors.push(m.text().slice(0,600));});
  const frames=n=>p.evaluate(async n=>{for(let i=0;i<n;i++)await new Promise(requestAnimationFrame)},n);
  const route=async(name,mutate)=>p.route('**/'+name+'.js',async r=>{
    const response=await r.fetch();
    await r.fulfill({response,body:mutate(await response.text())});
  });
  await route('profiler',s=>s.replace('sample++;','window.timing=source;(window.times??=[]).push(times);sample++;'));
  // In the candidate pipelines, only the current pose, wind, coverage and
  // position survive. Alpha and LOD rank tests call the production functions.
  await route('gpuScene',s=>s
   .replace('function render(pass,shadow,layer=0)','function render(pass,shadow,layer=0,mask=null)')
   .replace('if(shadow&&!casts)continue;','if(shadow&&(!casts||(mask!==null&&opaque!==mask)))continue;')
   .replace('shadow:(pass,layer)=>render(pass,1,layer)','shadow:(pass,layer,mask)=>render(pass,1,layer,mask)')
   .replace('fn canopyUV(',`
   @vertex fn depthVS(v:Vertex)->@builtin(position) vec4f{return surface(v,I4,I4).clip;}
   @vertex fn depthSkinVS(v:Vertex,@location(5) joints:vec4u,@location(6) weights:vec4f)->@builtin(position) vec4f{
     let ids=joints+u32(actors[v.id].info.y);
     let w=weights;
     let now=bones[ids.x].current*w.x+bones[ids.y].current*w.y+bones[ids.z].current*w.z+bones[ids.w].current*w.w;
     return surface(v,now,I4).clip;
   }
   struct DepthSurface { @builtin(position) clip:vec4f,@location(0) point:vec3f,@location(1) uv:vec2f,
    @location(2) params:vec4f,@location(3) @interpolate(flat) kind:u32 }
   fn masked(s:Surface)->DepthSurface{return DepthSurface(s.clip,s.point,s.uv,s.params,s.kind);}
   @vertex fn alphaVS(v:Vertex)->DepthSurface{return masked(surface(v,I4,I4));}
   @vertex fn alphaSkinVS(v:Vertex,@location(5) joints:vec4u,@location(6) weights:vec4f)->DepthSurface{
     let ids=joints+u32(actors[v.id].info.y);
     let w=weights;
     let now=bones[ids.x].current*w.x+bones[ids.y].current*w.y+bones[ids.z].current*w.z+bones[ids.w].current*w.w;
     return masked(surface(v,now,I4));
   }
   @fragment fn alphaFS(x:DepthSurface){
     var s:Surface;
     s.point=x.point;s.clip=x.clip;s.uv=x.uv;s.params=x.params;s.kind=x.kind;
     let alpha=textureSampleGrad(baseColour,repeatS,canopyUV(s),dpdx(s.uv),dpdy(s.uv)).a;
     if(reject(s,alpha)){discard;}
   }
   fn canopyUV(`)
   .replace('const pipelines=[0,1,2].map(shadow=>','const pipelines=[0,1,2,3,4].map(shadow=>')
   .replace("entryPoint:skinned?'skinVS':'staticVS'","entryPoint:shadow===4?(skinned?'depthSkinVS':'depthVS'):shadow===3?(skinned?'alphaSkinVS':'alphaVS'):skinned?'skinVS':'staticVS'")
   .replace("shadow===2?undefined:{module,entryPoint:shadow?","shadow===2||shadow===4?undefined:{module,entryPoint:shadow===3?'alphaFS':shadow?")
   .replace('const mode=shadow&&opaque?2:shadow;','const mode=(shadow&&opaque?2:shadow)+(shadow&&window.special?2:0);'));
  await route('gpuNative',s=>s
   .replace('return gpuImage(device,width,height,format,label);', "return gpuImage(device,width,height,format,label,label.startsWith('Sun visibility')?GPUTextureUsage.COPY_SRC:0);")
   .replace(/pass\(\['Sun shadows'[\s\S]*?\},cast\[i\]\);/,`
      const sd=shadowPass[i],add={colorAttachments:[],depthStencilAttachment:{...sd.depthStencilAttachment,depthLoadOp:'load'}};
      pass('Terrain '+i,sd,p=>ground.shadow(p,i),cast[i]);
      pass('Opaque '+i,add,p=>world.shadow(p,i,true),cast[i]);
      pass('Masked '+i,add,p=>world.shadow(p,i,false),cast[i]);
      if(i===0)pass('Grass 0',add,p=>grass.shadow?.(p,frame),cast[i]);
      if(window.taking===i){
        const image=shadowMaps[i],width=image.width,bytesPerRow=width*4,size=width*bytesPerRow;
        const copy=()=>{
          const buffer=device.createBuffer({size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
          encoder.copyTextureToBuffer({texture:image,aspect:'depth-only'},{buffer,bytesPerRow},[width,width]);
          return buffer;
        };
        const old=copy();
        window.special=true;
        const cp=encoder.beginRenderPass(sd);
        cp.setBindGroup(0,cast[i]);ground.shadow(cp,i);world.shadow(cp,i,true);world.shadow(cp,i,false);if(i===0)grass.shadow?.(cp,frame);cp.end();
        window.special=false;
        const next=copy();
        window.taking=null;
        setTimeout(async()=>{
          await Promise.all([old.mapAsync(GPUMapMode.READ),next.mapAsync(GPUMapMode.READ)]);
          const a=new Uint32Array(old.getMappedRange()),b=new Uint32Array(next.getMappedRange());
          let mismatch=0;
          for(let k=0;k<a.length;k++)if(a[k]!==b[k])mismatch++;
          window.diff={i,n:a.length,mismatch};old.destroy();next.destroy();
        },0);
      }`));

  await p.goto(new URL('?cinematic&strictGPU&vt=48&stats&renderer=webgpu#'+view,base).href,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.times?.length>3||document.querySelector('#phase')?.style.whiteSpace==='pre-wrap',null,{timeout:90000});
  assert.deepEqual(errors,[]);
  assert.match(await p.evaluate(()=>window.timing||''),/^GPU time/,'GPU timestamp queries required');
  await frames(24);
  const series=[[],[]];
  // Interleave both variants. Let startup and asynchronous readback settle
  // before each block. Compare medians of per-frame sums, not sums of medians.
  for(const mode of [false,true,true,false]){
    await p.evaluate(v=>window.special=v,mode);
    await frames(8);
    await p.evaluate(()=>window.times=[]);
    await frames(40);
    series[+mode].push(...await p.evaluate(()=>window.times));
  }
  const median=xs=>+xs.sort((a,b)=>a-b)[xs.length>>1].toFixed(3);
  const names=['Terrain','Opaque','Masked','Grass'];
  const summary=series.map((rows,mode)=>{
    assert.ok(rows.length,'Missing GPU timestamps');
    const result={shader:mode?'specialized':'original',samples:rows.length};
    const columns=Object.keys(rows[0]).filter(k=>names.some(name=>k.startsWith(name+' '))&&/ [012]$/.test(k));
    assert.equal(columns.length,10,'Missing shadow category');
    for(const key of columns)result[key]=median(rows.map(r=>r[key]));
    for(const category of [...names,'Opaque + Masked']){
      const keys=columns.filter(k=>category.includes(k.split(' ')[0]));
      result[category]=median(rows.map(r=>keys.reduce((n,k)=>n+r[k],0)));
    }
    return result;
  });
  console.log(view,'median GPU milliseconds');console.table(summary);
  // Render both pipelines from identical commands before advancing time.
  for(let i=0;i<3;i++){
    await p.evaluate(i=>{window.diff=null;window.taking=i;},i);
    await p.waitForFunction(()=>window.diff,null,{timeout:30000});
    const diff=await p.evaluate(()=>window.diff);
    console.log('Shadow depth',diff);
    assert.equal(diff.mismatch,0,'Shadow texels differ for cascade '+i);
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
