import * as T from 'three';
import {landData,terrain,terrainMaps} from './terrain.js';
import {createEcology} from './ecology.js';
import {updateFoliage} from './foliage.js';
import {createSky,water} from './water.js';
import {createForest} from './forest.js';
import {buildArchitecture,villageTrees} from './architecture.js';
import {createChurch} from './church.js';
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
const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
async function stage(n,message){
  document.querySelector('progress').value=n;
  el('phase').textContent=message;
  await nextFrame();
}
const V=T.Vector3;
async function run(){
  await stage(9,'Surveying the headlands');
  const context=canvas.getContext('webgl2',{antialias:false,powerPreference:'high-performance',alpha:false});
  if(!context)throw Error('WebGL 2 is required. Open the local demo in a browser with hardware acceleration.');
  const buffers=selectBuffers(context);
  const renderer=new T.WebGLRenderer({canvas,context,reversedDepthBuffer:buffers.reversed,alpha:false});
  buffers.reversed=renderer.capabilities.reversedDepthBuffer;
  el('depthMode').textContent=buffers.bits+' depth'+(buffers.reversed?'  ·  Reversed Z':'  ·  Standard Z');
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.01;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;
  let shaderError=false;
  renderer.debug.onShaderError=(gl,prog,v,f)=>{
    shaderError=true;
    const info=gl.getShaderInfoLog(v)+'\n'+gl.getShaderInfoLog(f)+'\n'+gl.getProgramInfoLog(prog);
    problem(info);throw Error(info);
  };
  // Fade warm sunlit foreground into bluish aerial perspective, retaining
  // crisp silhouettes on short sight lines.
  T.ShaderChunk.fog_fragment=T.ShaderChunk.fog_fragment.replace('fogDensity * fogDensity * vFogDepth * vFogDepth','fogDensity * vFogDepth * (0.64 + fogDensity * vFogDepth * .41)');
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(58,1,.45,3900);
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
  const land=await landData();
  await stage(24,'Growing the woodland');
  const ecology=createEcology(land);
  for(const [i,t] of villageTrees().entries())land.trees.push({...t,y:land.heightAt(t.x,t.z),seed:(.13+i*.623)%1});
  thickets(land,ecology);
  streetTrees(towns,land);
  const trees=createForest(scene,land.trees);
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
  const wildlife=createWildlife(scene,land.surfaceAt);
  const [maps,sky]=await Promise.all([groundWait,skyWait,trees.ready,keep.ready,church.ready]);
  await stage(66,'Tracing the waterways');
  const rocks=createRocks(scene,land,{maps});
  await stage(71,'Finding woodland trails');
  const woodland=createWoodland(scene,land,ecology,rocks);
  const ground=terrain(scene,land,maps);
  const meadow=createMeadow(scene,woodlandFloor(woodland.surfaceAt),ecology);
  const wetlands=createWetlands(scene,land,ground);
  const grove=createGrove(scene,land);
  const gardens=createGardens(scene,land);
  const roses=createRoses(scene,land);
  const planters=createPlanters(scene,land,keep);
  const underwood=createUnderwood(scene,land,trees.oakBark);
  if(buffers.reversed){
    const seen=new Set();
    scene.traverse(o=>{
      for(const m of Array.isArray(o.material)?o.material:[o.material]){
        if(!m?.polygonOffset||seen.has(m))continue;
        m.polygonOffsetFactor*=-1;m.polygonOffsetUnits*=-1;seen.add(m);
      }
    });
  }
  const sea=water(scene,land,light,buffers);
  const draw=optics(renderer,camera,scene,light,buffers);
  let dirty=true,quality=1,scale=1;
  let slow=0,fast=0,holdUntil=0;
  const maxSide=Math.min(context.getParameter(context.MAX_RENDERBUFFER_SIZE),renderer.capabilities.maxTextureSize);
  const auto=()=>el('quality').value==='auto';
  function resize(){
    const w=innerWidth,h=innerHeight;
    const limit=auto()?2400000:[1300000,3200000,6600000][quality];
    const ratio=Math.min(Math.max(1,devicePixelRatio),maxSide/Math.max(w,h),Math.sqrt(limit/(w*h)))*scale;
    renderer.setPixelRatio(ratio);renderer.setSize(w,h);sea.resize(w*ratio,h*ratio,quality);
    camera.aspect=w/h;camera.updateProjectionMatrix();dirty=true;
  }
  function applyQuality(){
    resize();
    const size=Math.min(maxSide,[1536,3072,4096][quality]);
    if(size!==sun.shadow.mapSize.x){
      sun.shadow.mapSize.set(size,size);sun.shadow.map?.dispose();sun.shadow.map=null;
    }
    slow=fast=0;holdUntil=performance.now()+2800;
  }
  function setQuality(){
    quality=auto()?Number(buffers.hdr&&maxSide>=4096):+el('quality').value;
    scale=1;applyQuality();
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
  const canRender=()=>!document.hidden&&document.hasFocus();
  window.addEventListener('resize',()=>{
    if(rendering)resize();
    else resizePending=true;
  });
  el('quality').onchange=setQuality;
  setQuality();
  const target=new V(),ahead=new V();
  const updateSun=()=>{
    const p=camera.position,sc=sun.shadow.camera;
    const span=p.y<35?185:p.y<180?316:p.y<540?551:1250;
    camera.getWorldDirection(ahead);target.copy(p).addScaledVector(ahead,span*.49);
    target.y=Math.max(20,Math.min(p.y,132));
    if(p.y>800)target.set(0,55,0);
    const snap=span/32;
    target.x=Math.round(target.x/snap)*snap;target.z=Math.round(target.z/snap)*snap;target.y=Math.round(target.y/snap)*snap;
    if(sun.target.position.distanceToSquared(target)>.01||dirty||sc.right!==span){
      sun.target.position.copy(target);
      Object.assign(sc,{left:-span,right:span,bottom:-span,top:span,near:10,far:3800});sc.updateProjectionMatrix();
      sun.shadow.normalBias=span*.00072;sun.shadow.bias=buffers.reversed?.000023:-.000023;
      dirty=true;
    }
    // Move the key light every frame, keeping the quality-dependent shadow
    // and reflection cadence when the camera is still.
    sun.position.copy(sun.target.position).addScaledVector(light.key,1800);
  };
  let clock=9,prev=performance.now(),lastFps=prev,frames=0,total=0,warming=false;
  function frame(now){
    const dt=Math.min(.055,Math.max(0,(now-prev)/1000));prev=now;
    if(el('animate').checked)clock+=dt;
    motion.step(dt);
    const hour=time.sample();
    light.update(hour);
    const {warmth,night}=light;
    if(!warming)woodland.update(camera,el('animate').checked?dt:0,hour,clock,quality,night,dt);
    cameraRange(camera,land,!!woodland.focus);
    camera.updateMatrixWorld();
    const reach=updateFoliage(camera,light,hour,clock,quality,dt);
    updateSun();
    scene.fog.density=light.density*Math.min(1,285/Math.max(1,camera.position.y-88));
    ground.update(camera,quality);trees.update(camera,clock,quality,night,dt,el('paths').checked);
    wetlands.update(camera);
    grove.update(camera,trees.reach);
    gardens.update(camera);
    roses.update(camera);
    planters.update(camera);
    residents.update(camera,clock,night);
    underwood.update(camera);
    rocks.update(camera,quality);harbour.update(clock,night);margins.update(camera,reach);church.update(clock,camera,night);
    meadow.update(camera,reach);keep.update(clock,night,camera,quality);wildlife.update(clock,night,camera);sky.update(clock,warmth,night);
    renderer.shadowMap.needsUpdate=dirty||total%[6,3,2][quality]===0;
    sea.update(renderer,camera,clock,warmth,quality,dirty,night);
    draw(clock,warmth,quality,night);
    dirty=false;total++;frames++;
    if(now-lastFps>1000){
      const fps=Math.round(frames*1000/(now-lastFps));
      adapt(fps,now);
      el('readout').textContent=fps+' fps  ·  '+canvas.width+' × '+canvas.height+'  ·  '+Math.round(camera.position.y)+' m above sea level';
      el('depthMode').textContent=buffers.bits+' depth  ·  '+(buffers.reversed?'Reversed Z':'Standard Z')+'  ·  '+['Performance','High','Ultra'][quality];
      frames=0;lastFps=now;
    }
  }
  await stage(86,'Warming the light');
  warming=true;
  motion.alternate();
  if(canRender())frame(performance.now());
  await stage(94,'Preparing the grove');
  warming=false;
  motion.restore();
  if(canRender())frame(performance.now());
  if(shaderError)return;
  await stage(100,el('place').textContent);
  time.start();
  const loading=el('loading');loading.style.opacity=0;loading.style.pointerEvents='none';
  setTimeout(()=>loading.remove(),750);

  // Stop scheduling WebGL work even when the window remains visible behind
  // another app. Focus and visibility events often arrive in pairs.
  function setRendering(active){
    if(rendering===active)return;
    rendering=active;
    time.setSuspended(!active);
    document.body.classList.toggle('suspended',!active);
    if(!active){
      renderer.setAnimationLoop(null);
      motion.clearInput();
      return;
    }
    if(resizePending){resize();resizePending=false;}
    // Exclude the gap from flight, wind and adaptive quality measurements.
    prev=lastFps=performance.now();
    frames=slow=fast=0;holdUntil=prev+2800;dirty=true;
    renderer.setAnimationLoop(frame);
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
run();
