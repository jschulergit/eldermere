import * as T from 'three';
import {openGPU,createNative,recover,backend} from './gpuNative.js';
import {monitor,glTimers} from './profiler.js';
import {configureTextures,texturesReady,textureStats} from './textures.js';
import {landData,terrain,terrainMaps} from './terrain.js';
import {createEcology} from './ecology.js';
import {updateFoliage} from './foliage.js';
import {createSky,water} from './water.js';
import {createGusts} from './gusts.js';
import {cascades} from './sunShadows.js';
import {createForest} from './forest.js';
import {buildArchitecture,villageTrees} from './architecture.js';
import {createChurch} from './church.js';
import {tracks} from './spoor.js';
import {forestFloor} from './fallen.js';
import {woodlandEdge} from './woodlandEdge.js';
import {createPrairie} from './prairie.js';
import {createMeadow} from './meadow.js';
import {createWetlands} from './wetlands.js';
import {createGrove} from './grove.js';
import {createGardens} from './gardens.js';
import {towns} from './routes.js';
import {streetTrees} from './settlements.js';
import {townsfolk} from './townsfolk.js';
import {createRoses} from './roses.js';
import {createPlanters} from './planters.js';
import {createUnderwood,woodlandFloor} from './underwood.js';
import {createWildlife} from './wildlife.js';
import {createWoodland} from './wildwood.js';
import {pilot} from './pilot.js';
import {createLighting,timeControls} from './daylight.js';
import {optics} from './optics.js';
import {createRocks} from './rocks.js';
import {createHarbour} from './harbour.js';
import {fields,thickets} from './banks.js';
import {selectBuffers,setDepthMode,cameraRange} from './precision.js';

const el=id=>document.getElementById(id), canvas=el('island');
const canRender=()=>!document.hidden&&document.hasFocus();
async function stage(n,message){
  document.querySelector('progress').value=n;
  el('phase').textContent=message;
  // Progress paints are optional. A tab can be hidden while its next
  // animation frame is pending, in which case the browser may never run it.
  if(!canRender())return;
  await new Promise(resolve=>{
    const id=requestAnimationFrame(done);
    window.addEventListener('blur',done);
    document.addEventListener('visibilitychange',done);
    function done(){
      cancelAnimationFrame(id);
      window.removeEventListener('blur',done);
      document.removeEventListener('visibilitychange',done);
      resolve();
    }
  });
}
let gpu;
async function run(){
  await stage(9,'Surveying the headlands');
  gpu=await openGPU(canvas);
  const context=gpu?null:canvas.getContext('webgl2',{antialias:false,powerPreference:'high-performance',alpha:false});
  if(!gpu&&!context)throw Error('WebGPU or WebGL 2 is required. Open the local demo in a browser with hardware acceleration.');
  configureTextures(gpu?.device||context);
  const query=new URLSearchParams(location.search),mode=el('rendererMode'),budget=el('vtBudget');
  mode.value=['webgl','webgpu'].includes(backend)?backend:'auto';
  mode.onchange=()=>{
    const url=new URL(location.href);
    url.searchParams.delete('recovered');
    url.searchParams.set('renderer',mode.value);
    url.searchParams.set('vt',budget.value);
    if(el('timings').checked)url.searchParams.set('stats','');else url.searchParams.delete('stats');
    const preset=el('quality').value;
    if(preset==='3')url.searchParams.set('cinematic','');else url.searchParams.delete('cinematic');
    url.searchParams.set('quality',preset);
    motion.saveView(url);
    location.assign(url);
  };
  budget.disabled=!gpu;
  let selected=query.get('vt');
  try{selected??=localStorage.getItem('eldermere.vt');}catch{}
  if([...budget.options].some(o=>o.value===selected))budget.value=selected;
  budget.onchange=()=>{
    try{localStorage.setItem('eldermere.vt',budget.value);
      if(query.has('vt')){const url=new URL(location.href);url.searchParams.set('vt',budget.value);history.replaceState(null,'',url);}
    }catch{}
  };
  const api=gpu?'WebGPU':(query.has('recovered')||backend==='webgpu'?'WebGL 2 fallback':'WebGL 2');
  const meter=monitor(api,textureStats);
  const glMeter=gpu?null:glTimers(context,meter);
  const buffers=gpu?{hdr:true,reversed:true,bits:'32F'}:selectBuffers(context);
  const renderer=gpu?{toneMappingExposure:1}:new T.WebGLRenderer({canvas,context,reversedDepthBuffer:buffers.reversed,alpha:false});
  if(!gpu)buffers.reversed=renderer.capabilities.reversedDepthBuffer;
  el('depthMode').textContent=buffers.bits+' depth'+(buffers.reversed?'  ·  Reversed Z':'  ·  Standard Z');
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.01;
  let shaderError=false;
  if(!gpu){
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFShadowMap;
    renderer.shadowMap.autoUpdate=false;
    renderer.debug.onShaderError=(gl,prog,v,f)=>{
      shaderError=true;
      const info=gl.getShaderInfoLog(v)+'\n'+gl.getShaderInfoLog(f)+'\n'+gl.getProgramInfoLog(prog);
      problem(info);throw Error(info);
    };
  }
  // Fade warm sunlit foreground into bluish aerial perspective, retaining
  // crisp silhouettes on short sight lines.
  T.ShaderChunk.fog_fragment=T.ShaderChunk.fog_fragment.replace('fogDensity * fogDensity * vFogDepth * vFogDepth','fogDensity * vFogDepth * (0.64 + fogDensity * vFogDepth * .41)');
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(58,1,.45,3900);
  if(gpu)camera.coordinateSystem=T.WebGPUCoordinateSystem;
  setDepthMode(camera,buffers.reversed);
  const sun=new T.DirectionalLight(0xffe1b9,3.1);
  const ambient=new T.HemisphereLight(0xd5e8ff,0xb59972,1.52);
  scene.add(ambient,sun,sun.target);
  sun.castShadow=true;
  setDepthMode(sun.shadow.camera,buffers.reversed);
  sun.shadow.mapSize.set(3072,3072);
  sun.shadow.bias=-.00012;sun.shadow.normalBias=.22;sun.shadow.radius=1.65;
  scene.fog=new T.FogExp2(0xbcd5e2,.001);
  const light=createLighting(sun,ambient,scene.fog,renderer);
  const skyWait=createSky(scene,light);
  const land=await landData(!!gpu);
  await stage(24,'Growing the woodland');
  const ecology=createEcology(land);
  for(const [i,t] of villageTrees().entries())land.trees.push({...t,y:land.heightAt(t.x,t.z),seed:(.13+i*.623)%1});
  thickets(land,ecology);
  streetTrees(towns,land);
  const trees=createForest(scene,land.trees,!!gpu);
  const groundWait=terrainMaps();
  await stage(42,'Raising the keep');
  const keep=buildArchitecture(scene,land.heightAt);
  const residents=townsfolk(scene,[
    ...towns.map(t=>({...t,y:t.y+.046})),
    {x:-84,y:5.011,z:74,theme:'guild',seed:5487,size:'small',name:'Fountain Court'}
  ]);
  const church=createChurch(scene);
  const harbour=createHarbour(scene,land.heightAt,keep.wood);
  const margins=fields(scene,land,ecology);
  const [maps,sky]=await Promise.all([groundWait,skyWait,trees.ready,keep.ready,church.ready,texturesReady()]);
  await stage(66,'Tracing the waterways');
  const rocks=createRocks(scene,land,{maps});
  await stage(71,'Finding woodland trails');
  const woodland=createWoodland(scene,land,ecology,rocks);
  const wildlife=createWildlife(scene,land.surfaceAt,woodland.habitat);
  const ground=terrain(scene,land,maps,trees.oakBark);
  const imprints=tracks(scene,land,woodland),timber=forestFloor(scene,land,woodland);
  const edge=woodlandEdge(scene,land,woodland,trees,ecology);
  const meadow=gpu?null:createMeadow(scene,woodlandFloor(woodland.surfaceAt),ecology);
  const prairie=gpu?null:createPrairie(scene,land,woodlandFloor(woodland.surfaceAt),ecology,woodland);
  const gusts=gpu?null:createGusts(scene,land);
  const wetlands=createWetlands(scene,land,ground);
  const grove=createGrove(scene,land);
  const gardens=createGardens(scene,land);
  const roses=createRoses(scene,land);
  const planters=createPlanters(scene,land,keep);
  const underwood=createUnderwood(scene,land,trees.oakBark,woodland,ecology);
  if(buffers.reversed){
    const seen=new Set();
    scene.traverse(o=>{
      for(const m of Array.isArray(o.material)?o.material:[o.material]){
        if(!m?.polygonOffset||seen.has(m))continue;
        m.polygonOffsetFactor*=-1;m.polygonOffsetUnits*=-1;seen.add(m);
      }
    });
  }
  const sea=gpu?null:water(scene,land,light,buffers);
  let dirty=true,quality=1,scale=1;
  let slow=0,fast=0,holdUntil=0;
  const maxSide=gpu?gpu.device.limits.maxTextureDimension2D:Math.min(context.getParameter(context.MAX_RENDERBUFFER_SIZE),renderer.capabilities.maxTextureSize);
  const cascaded=gpu?null:cascades(scene,sun,buffers,maxSide);
  const draw=gpu?null:optics(renderer,camera,scene,light,buffers,sun,cascaded.close,land);
  if(query.has('cinematic'))el('quality').value='3';
  else if(['auto','0','1','2','3'].includes(query.get('quality')))el('quality').value=query.get('quality');
  const auto=()=>el('quality').value==='auto';
  function resize(){
    const w=innerWidth,h=innerHeight;
    const limit=auto()?2400000:[1300000,3200000,6600000,Infinity][quality];
    const ratio=Math.min(Math.max(1,devicePixelRatio),maxSide/Math.max(w,h),Math.sqrt(limit/(w*h)))*scale;
    if(gpu){
      canvas.width=Math.max(1,Math.floor(w*ratio));canvas.height=Math.max(1,Math.floor(h*ratio));
      canvas.style.width=w+'px';canvas.style.height=h+'px';
    }else{
      renderer.setPixelRatio(ratio);renderer.setSize(w,h);sea.resize(w*ratio,h*ratio,Math.min(quality,2));
    }
    camera.aspect=w/h;camera.updateProjectionMatrix();dirty=true;
  }
  function applyQuality(){
    resize();
    const size=Math.min(maxSide,[1536,3072,4096,3072][quality]);
    if(size!==sun.shadow.mapSize.x){
      sun.shadow.mapSize.set(size,size);sun.shadow.map?.dispose();sun.shadow.map=null;
    }
    slow=fast=0;holdUntil=performance.now()+2800;
  }
  function setQuality(){
    quality=auto()?Number(buffers.hdr&&maxSide>=4096):+el('quality').value;
    scale=1;
    if(quality!==3)el('engine').textContent='';
    applyQuality();
  }
  // Use sustained frame times, not GPU names. Lower resolution first, then
  // geometry and effects if the device still cannot hold a usable frame rate.
  function adapt(fps,now){
    if(!auto()||now<holdUntil||document.hidden||el('panel').open)return;
    slow=fps<36?slow+1:0;
    fast=fps>56?fast+1:0;
    if(slow>=2){
      if(scale>.73){scale=Math.max(.72,scale-.14);resize();}
      else if(quality){quality=0;scale=.86;applyQuality();}
      else if(scale>.57){scale=.56;resize();}
    }else if(fast>=6&&scale<1){
      scale=Math.min(1,scale+.07);resize();
    }else return;
    slow=fast=0;holdUntil=now+2500;
  }
  const refresh=()=>{dirty=true;};
  const time=timeControls(refresh);
  const motion=pilot(canvas,camera,land,refresh,time,woodland);
  let rendering,resizePending=false;
  window.addEventListener('resize',()=>{
    if(rendering)resize();
    else resizePending=true;
  });
  el('quality').onchange=setQuality;
  setQuality();
  let native;
  if(gpu){
    await stage(81,'Preparing the WebGPU landscape');
    ground.update(camera,3,woodland,0);
    native=await createNative(gpu,{camera,canvas,scene,land,light,sun,ambient,woodland,trees,maps,ecology,meter});
  }
  let clock=9,prev=performance.now(),lastFps=prev,frames=0,total=0,warming=false;
  function frame(now){
    const elapsed=Math.max(0,(now-prev)/1000);prev=now;
    const dt=Math.min(.055,elapsed);
    if(el('animate').checked)clock+=dt;
    // Flight follows wall time even below 18 fps. Limit catch-up after long stalls.
    const flightStart=motion.step(Math.min(.5,elapsed));
    const hour=time.sample();
    const cinematic=quality===3,level=Math.min(quality,2);
    light.update(hour,cinematic);
    ground.update(camera,gpu?3:quality,woodland,dt);
    const {warmth,night}=light;
    if(!warming)woodland.update(camera,el('animate').checked?dt:0,hour,clock,quality,night,dt,flightStart);
    cameraRange(camera,land,!!woodland.focus);
    camera.updateMatrixWorld();
    const reach=updateFoliage(camera,light,hour,clock,level,dt,cinematic);
    if(!warming&&!gpu)gusts(camera,clock,cinematic);
    cascaded?.update(camera,light,quality);
    scene.fog.density=light.density*Math.min(1,285/Math.max(1,camera.position.y-88));
    trees.update(camera,clock,level,night,dt,el('paths').checked);
    wetlands.update(camera);
    grove.update(camera,trees.reach);
    gardens.update(camera);
    roses.update(camera);
    planters.update(camera);
    residents.update(camera,clock,night);
    underwood.update(camera,cinematic,quality);
    if(!warming){
      edge(camera,clock,quality);
      timber(camera,cinematic);
      imprints(camera,clock,night,cinematic);
    }
    rocks.update(camera,level);harbour.update(clock,night);margins.update(camera,reach);church.update(clock,camera,night);
    meadow?.update(camera,reach,quality);
    prairie?.update(camera,clock,el('animate').checked?dt:0,hour,quality);
    keep.update(clock,night,camera,level);wildlife.update(clock,night,camera);sky.update(clock,warmth,night);
    if(gpu){
      native.render({clock,dt,hour,quality,vtMB:+budget.value,paths:el('paths').checked,exposure:renderer.toneMappingExposure});
    }else{
      sun.shadow.autoUpdate=!cinematic;
      sun.shadow.needsUpdate=cinematic&&(dirty||total%3===0);
      renderer.shadowMap.needsUpdate=!cinematic&&(dirty||total%[6,3,2][quality]===0);
      glMeter.begin();
      glMeter.run('Water reflections',()=>sea.update(renderer,camera,clock,warmth,level,dirty,night,woodland,cinematic));
      if(cinematic)renderer.shadowMap.needsUpdate=true;
      draw(clock,warmth,quality,night,glMeter);
      glMeter.end();
      meter.refresh({quality,width:canvas.width,height:canvas.height});
    }
    dirty=false;total++;frames++;
    if(now-lastFps>1000){
      const fps=Math.round(frames*1000/(now-lastFps));
      adapt(fps,now);
      el('readout').textContent=fps+' fps  ·  '+canvas.width+' × '+canvas.height+'  ·  '+Math.round(camera.position.y)+' m above sea level';
      el('depthMode').textContent=buffers.bits+' depth  ·  '+(buffers.reversed?'Reversed Z':'Standard Z')+'  ·  '+['Performance','High','Ultra','Cinematic'][quality];
      frames=0;lastFps=now;
    }
  }
  await stage(86,'Warming the light');
  if(!gpu&&canRender()){
    warming=true;
    motion.alternate();
    frame(performance.now());
  }
  await stage(94,'Preparing the grove');
  warming=false;
  motion.restore();
  // Always present the requested view before removing the loading screen.
  // Focus only gates the recurring loop below.
  if(resizePending){resize();resizePending=false;}
  frame(performance.now());
  if(shaderError)return;
  await stage(100,el('place').textContent);
  globalThis.elderLoaded?.(textureStats().entries.map(t=>t.name));
  time.start();
  const loading=el('loading');loading.style.opacity=0;loading.style.pointerEvents='none';
  setTimeout(()=>loading.remove(),750);

  let nativeHandle;
  function pump(now){
    if(!rendering)return;
    try{frame(now);nativeHandle=requestAnimationFrame(pump);}catch(error){recover(error);}
  }
  // Stop scheduling frames even when the window remains visible behind
  // another app. Focus and visibility events often arrive in pairs.
  function setRendering(active){
    if(rendering===active)return;
    rendering=active;
    time.setSuspended(!active);
    document.body.classList.toggle('suspended',!active);
    if(!active){
      if(gpu)cancelAnimationFrame(nativeHandle);else renderer.setAnimationLoop(null);
      motion.clearInput();
      return;
    }
    if(resizePending){resize();resizePending=false;}
    // Exclude the gap from flight, wind and adaptive quality measurements.
    prev=lastFps=performance.now();
    frames=slow=fast=0;holdUntil=prev+2800;dirty=true;
    if(gpu)nativeHandle=requestAnimationFrame(pump);else renderer.setAnimationLoop(frame);
  }
  const suspend=()=>setRendering(false);
  const syncFocus=()=>setRendering(canRender());
  window.addEventListener('blur',suspend);
  window.addEventListener('focus',syncFocus);
  document.addEventListener('visibilitychange',syncFocus);
  window.addEventListener('pagehide',suspend);
  window.addEventListener('pageshow',syncFocus);
  syncFocus();
}
run().catch(e=>{if(gpu)recover(e);else window.problem(e.stack||String(e));});
