import * as T from 'three';
import {code,bind,globalLayout,illuminationFields,inverseDepth,gpuImage} from './gpuShared.js';
import {texturePool} from './gpuImages.js';
import {sceneMeshes} from './gpuScene.js';
import {gpuTerrain} from './gpuTerrain.js';
import {gpuPrairie} from './gpuPrairie.js';
import {postProcess} from './gpuPost.js';
import {gpuEffects} from './gpuEffects.js';
import {gpuTimers} from './profiler.js';
import {foliageUniforms} from './foliage.js';
import {setDepthMode} from './precision.js';

const options=new URLSearchParams(location.search);
export const backend=options.get('renderer')||'auto';
let lost=false;
export function recover(error){
  if(lost)return;
  lost=true;
  console.error('WebGPU',error?.message||error);
  if(options.has('strictGPU')){window.problem(error?.message||String(error));return;}
  const url=new URL(location.href);url.searchParams.set('renderer','webgl');url.searchParams.set('recovered','1');
  location.replace(url);
}
export async function openGPU(canvas){
  if(!navigator.gpu||backend==='webgl')return null;
  let surface;
  try{
    const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
    if(!adapter)return null;
    const requiredFeatures=['timestamp-query','texture-compression-bc','texture-compression-etc2','texture-compression-astc'].filter(f=>adapter.features.has(f));
    const device=await adapter.requestDevice({requiredFeatures});
    surface=canvas.getContext('webgpu');
    if(!surface){device.destroy();return null;}
    const format=navigator.gpu.getPreferredCanvasFormat();
    surface.configure({device,format,alphaMode:'opaque'});
    device.lost.then(info=>{if(info.reason!=='destroyed')recover(info);});
    device.addEventListener('uncapturederror',e=>recover(e.error));
    return {device,surface,format};
  }catch(error){
    if(options.has('strictGPU'))throw error;
    if(surface){recover(error);throw error;}
    console.warn('WebGPU initialization failed',error);return null;
  }
}

const shifts=[[.5,.3333],[.25,.6667],[.75,.1111],[.125,.4444],[.625,.7778],[.375,.2222],[.875,.5556],[.0625,.8889]];
export async function createNative({device,surface,format},inputs){
  const {camera,canvas,light,sun,ambient,scene,trees,meter}=inputs;
  const timers=gpuTimers(device,meter.put);
  const globals=globalLayout(device),images=texturePool(device);
  const state={device,globals,code,images,...inputs};
  const lights=illuminationFields(device);
  const world=sceneMeshes(device,globals,images,scene);
  const ground=await gpuTerrain(state);
  const grass=await gpuPrairie(state);
  const effects=await gpuEffects(state);
  const post=postProcess(device,globals,images,scene,format,inputs.land.gpuTerrainFields.survey);
  const z=inverseDepth(device);
  const data=new Float32Array(148);
  const frameBuffer=label=>device.createBuffer({label,size:data.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const uniforms=frameBuffer('Shared frame data');
  const mirrorData=new Float32Array(data.length);
  const mirrorUniforms=frameBuffer('Reflected camera');
  // Reuse the depth pipelines for each projection. Only the active
  // shadowVP slot changes for the two outer depth passes.
  const castBuffers=[uniforms,frameBuffer('Valley casters'),frameBuffer('Horizon casters')];
  const depthData=new Float32Array(data.length);
  const mirrorVP=new T.Matrix4(),orientation=new T.Matrix4().makeScale(.9,-.9,1);
  const waterPlane=new T.Matrix4().makeScale(1,-1,1),sample=new T.Vector3();
  let reflected,mirrorTargets=[],mirrorPass;
  // Choose the dominant nearby plane. Far water retains screen-space
  // reflections. The land survey and all indirect geometry stay shared.
  function waterLevel(eye){
    if(eye.y>380)return -1;
    let nearest=58*58,level=0;
    for(const b of inputs.land.ponds){
      const d=(eye.x-b.x)**2+(eye.z-b.z)**2+(eye.y-b.level)**2;
      if(d>nearest||eye.y<=b.level)continue;
      sample.set(b.x,b.level,b.z).applyMatrix4(camera.matrixWorldInverse);
      if(sample.z>8||Math.abs(sample.x)>8-sample.z/camera.projectionMatrix.elements[0]||
          Math.abs(sample.y)>8-sample.z/camera.projectionMatrix.elements[5])continue;
      level=b.level;nearest=d;
    }
    return level;
  }
  const dummy=gpuImage(device,1,1,'depth32float','Inactive shadow sampler').createView();
  const filter=device.createSampler({compare:'greater-equal',magFilter:'linear',minFilter:'linear'});
  let hdr,depth,velocity,full,cast,attachments,shadowPass;
  let shadowMaps=[];
  let w=0,h=0,side=0,frameId=0,priorClock=0,lastNight=0,lastFov=0;
  const priorPosition=new T.Vector3(),priorRotation=new T.Quaternion();
  const vp=new T.Matrix4(),oldVP=new T.Matrix4(),matrix=new T.Matrix4();
  const solar=new T.OrthographicCamera(-1,1,1,-1,1,2200),target=new T.Vector3(),direction=new T.Vector3();
  solar.coordinateSystem=T.WebGPUCoordinateSystem;
  setDepthMode(solar,true);
  function resize(width,height,resolution){
    for(const old of [hdr,depth,velocity,...shadowMaps,...mirrorTargets])old?.destroy();
    w=width;h=height;side=resolution;lastFov=0;
    hdr=gpuImage(device,w,h,'rgba16float','Linear scene radiance');
    velocity=gpuImage(device,w,h,'rg16float','Object motion');
    depth=gpuImage(device,w,h,'depth32float','Main depth');
    const sizes=[side,Math.round(side*.75),side*.5];
    shadowMaps=sizes.map((n,i)=>gpuImage(device,n,n,'depth32float','Sun visibility '+i));
    const [sunView,middle,horizon]=shadowMaps.map(t=>t.createView());
    const visibility=z.resize(w,h,depth);
    const common=buffer=>bind(device,globals,[{buffer},visibility,sunView,filter,...lights,middle,horizon]);
    full=common(uniforms);
    cast=castBuffers.map(buffer=>bind(device,globals,[{buffer},visibility,dummy,filter,...lights,dummy,dummy]));
    const color=hdr.createView(),motion=velocity.createView(),d=depth.createView();
    const ratio=Math.min(1,[512,800,1152,1536][frame.quality]/Math.max(w,h));
    const mw=Math.max(1,Math.round(w*ratio)),mh=Math.max(1,Math.round(h*ratio));
    mirrorTargets=['rgba16float','rg16float','depth32float'].map((fmt,i)=>gpuImage(device,mw,mh,fmt,'Reflection '+i));
    const [waterColour,aux,waterDepth]=mirrorTargets.map(t=>t.createView());
    reflected=common(mirrorUniforms);
    mirrorPass={colorAttachments:[{view:waterColour,loadOp:'clear',storeOp:'store'},
      {view:aux,loadOp:'clear',storeOp:'discard'}],depthStencilAttachment:{
      view:waterDepth,depthClearValue:0,depthLoadOp:'clear',depthStoreOp:'discard'}};
    post.resize(w,h,color,motion,d,waterColour);
    const depthAttachment=(view,load)=>({view,depthClearValue:0,depthLoadOp:load,depthStoreOp:'store'});
    shadowPass=[sunView,middle,horizon].map(view=>({colorAttachments:[],depthStencilAttachment:depthAttachment(view,'clear')}));
    attachments=['clear','load'].map(loadOp=>({
      colorAttachments:[color,motion].map(view=>({view,loadOp,storeOp:'store'})),
      depthStencilAttachment:depthAttachment(d,loadOp)
    }));
  }
  const frame={...inputs,device,sunVolume:new T.Frustum()};
  const color=(c,gain,x,i)=>data.set([c.r*gain,c.g*gain,c.b*gain,x],i);
  const position=(p,i,v)=>data.set([p.x,p.y,p.z,v],i);
  function render(settings){
    if(lost)return;
    const {clock,dt,hour,quality,vtMB}=settings;
    const {width,height}=canvas;
    Object.assign(frame,settings,{width,height,night:light.night});
    const res=Math.min(device.limits.maxTextureDimension2D,[1536,2048,3072,4096][quality]);
    if(w!==width||h!==height||side!==res)resize(width,height,res);
    const eye=camera.position;
    const movement=eye.distanceTo(priorPosition),rotation=Math.abs(priorRotation.dot(camera.quaternion));
    const valid=lastFov===camera.fov&&movement<6&&rotation>.968&&Math.abs(light.night-lastNight)<.074;
    const check=valid&&movement<.52&&rotation>.9991&&frameId%13!==0;
    const pm=camera.projectionMatrix,offset=shifts[frameId%8];
    if(quality){pm.elements[8]=(offset[0]-.5)*2/w;pm.elements[9]=(offset[1]-.5)*2/h;}
    vp.multiplyMatrices(pm,camera.matrixWorldInverse);
    vp.toArray(data,0);(valid?oldVP:vp).toArray(data,16);matrix.copy(vp).invert().toArray(data,32);
    // Fit a detailed contact map, a valley map and a horizon map. Anchor
    // to the observer instead of rescaling every time a roof or bank passes
    // below. Ease out to a fixed island view as the camera climbs.
    const rise=Math.max(0,eye.y-52);
    const overview=T.MathUtils.smoothstep(eye.y,440,1480);
    const span=Math.min(1460,52+rise*1.08);
    const spans=[span,Math.min(1730,222+rise*1.17),Math.min(2210,910+rise*1.21)];
    const bias=[];
    camera.getWorldDirection(direction);
    for(let i=0;i<3;i++){
      const radius=spans[i],n=shadowMaps[i].width;
      target.copy(eye).addScaledVector(direction,radius*(.39-.065*i));
      target.y=Math.min(eye.y,62);
      target.multiplyScalar(1-overview);target.y+=overview*54;
      solar.far=Math.max(3400,radius*3.5);
      solar.position.copy(target).addScaledVector(light.key,.5*solar.far);
      solar.lookAt(target);solar.updateMatrixWorld();
      Object.assign(solar,{left:-radius,right:radius,top:radius,bottom:-radius});
      solar.updateProjectionMatrix();
      matrix.multiplyMatrices(solar.projectionMatrix,solar.matrixWorldInverse);
      for(const j of [12,13])matrix.elements[j]=Math.round(matrix.elements[j]*n*.5)*2/n;
      matrix.toArray(data,[48,112,128][i]);
      bias.push((.009+.75*radius/n)/solar.far);
    }
    frame.sunVolume.setFromProjectionMatrix(matrix,T.WebGPUCoordinateSystem,true);
    data.set([1/spans[1],1/spans[2],bias[1],bias[2]],144);
    position(eye,64,clock);position(valid?priorPosition:eye,68,valid?priorClock:clock);
    position(light.key,72,light.night);color(sun.color,sun.intensity,hour,76);
    color(ambient.color,ambient.intensity,quality,80);
    color(ambient.groundColor,ambient.intensity,foliageUniforms.elderDew.value,84);
    color(scene.fog.color,1,scene.fog.density,88);
    // Retain blue skylight in open shade. Let grazing sunlight colour
    // the direct beam, reflected ground light and low valley haze.
    const late=(1-light.night)*T.MathUtils.smoothstep(Math.abs(hour-12),.86,3.94);
    data[76]*=1+.145*late;data[77]*=1+.044*late;data[78]*=1-.086*late;
    data[84]*=1+.23*late;data[85]*=1+.128*late;
    data[88]*=1+.28*late;data[89]*=1+.103*late;data[90]*=1-.069*late;
    data.set([w,h,+check,frameId,camera.near,camera.far,pm.elements[5],bias[0],
      light.warmth,+settings.paths,trees.reach,1/span],92);
    const plane=frame.plane=waterLevel(eye);
    position(light.moon,104,plane);
    data.set([settings.exposure,camera.userData.meadowFocus?camera.userData.stagRange:0,dt,+valid],108);
    device.queue.writeBuffer(uniforms,0,data);
    depthData.set(data);
    for(let i=1;i<=2;i++){
      depthData.set(data.subarray(96+i*16,112+i*16),48);
      device.queue.writeBuffer(castBuffers[i],0,depthData);
    }
    if(plane>=0){
      waterPlane.elements[13]=plane*2;
      mirrorVP.multiplyMatrices(vp,waterPlane).premultiply(orientation);
      mirrorData.set(data);mirrorVP.toArray(mirrorData,0);mirrorVP.toArray(mirrorData,16);
      matrix.copy(mirrorVP).invert().toArray(mirrorData,32);
      mirrorData[65]=mirrorData[69]=plane*2-eye.y;
      mirrorData[94]=-1; // reflected view, disable Hi-Z and clip below the bank
      device.queue.writeBuffer(mirrorUniforms,0,mirrorData);
    }
    ground.update(frame);world.update(frame);grass.update(frame);effects.update(frame);post.update(frame);
    const encoder=device.createCommandEncoder({label:'Eldermere frame'});
    timers.begin();
    function pass(name,desc,fn,group=full){
      timers.run(encoder,name,desc,p=>{if(group)p.setBindGroup(0,group);fn(p,frame);});
    }
    pass('Terrain LOD and pages',null,ground.compute);
    pass('Vegetation placement',null,grass.compute);
    pass('Scene culling',null,world.compute);
    for(let i=0;i<3;i++){
      pass(['Sun shadows','Valley shadows','Horizon shadows'][i],shadowPass[i],p=>{
        ground.shadow(p,i);world.shadow(p,i);
        if(i===0)grass.shadow?.(p,frame);
      },cast[i]);
    }
    if(plane>=0)pass('Water reflections',mirrorPass,p=>{
      ground.draw(p,frame);world.draw(p,frame);
    },reflected);
    pass('Terrain',attachments[0],ground.draw);
    pass('Objects and wildlife',attachments[1],world.draw);
    pass('Meadow',attachments[1],grass.draw);
    pass('Trails and effects',attachments[1],effects.draw);
    pass('Depth pyramid',null,z.reduce,null);
    post.render(pass,surface.getCurrentTexture().createView(),frameId%2);
    timers.submit(encoder);
    meter.refresh(frame,{terrain:ground.stats,scene:world.stats,prairie:grass.stats});
    pm.elements[8]=pm.elements[9]=0;
    priorPosition.copy(eye);priorRotation.copy(camera.quaternion);oldVP.copy(vp);
    lastNight=light.night;priorClock=clock;lastFov=camera.fov;frameId++;
  }
  return {render,stats:{terrain:ground.stats,scene:world.stats,prairie:grass.stats,materials:images.stats}};
}
