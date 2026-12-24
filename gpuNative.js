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

export async function createNative({device,surface,format},inputs){
  const {camera,canvas,light,sun,ambient,scene,trees,meter}=inputs;
  const timers=gpuTimers(device,meter);
  const globals=globalLayout(device),images=texturePool(device);
  const state={device,globals,code,images,...inputs};
  const lights=illuminationFields(device);
  const world=sceneMeshes(device,globals,images,scene);
  const ground=await gpuTerrain(state);
  const grass=await gpuPrairie(state);
  const effects=await gpuEffects(state);
  const post=postProcess(device,globals,images,scene,format,inputs.land.gpuTerrainFields.survey,effects);
  const z=inverseDepth(device);
  const data=new Float32Array(156);
  const previousProjection=new T.Matrix4();
  const frameBuffer=label=>device.createBuffer({label,size:data.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const uniforms=frameBuffer('Shared frame data');
  const mirrorData=new Float32Array(data.length);
  const mirrorUniforms=frameBuffer('Reflected camera');
  // Reuse the depth pipelines for each projection. Only the active
  // shadowVP slot changes for the two outer depth passes.
  const castBuffers=[uniforms,frameBuffer('Valley casters'),frameBuffer('Horizon casters')];
  const depthData=new Float32Array(data.length);
  const mirrorVP=new T.Matrix4(),orientation=new T.Matrix4().makeScale(.9,-.9,1);
  const waterPlane=new T.Matrix4().makeScale(1,-1,1),sample=new T.Vector4();
  let reflected,mirrorTargets=[],mirrorPass;
  const viewVolume=new T.Frustum(),nearby=[];
  // No three pond centres on the island fit within the 58 m range.
  // Retain two cameras but only allocate colour targets on demand.
  const pondViews=[0,1].map(i=>({
    uniforms:frameBuffer('Reflected pond camera '+i),volume:new T.Frustum(),rect:new T.Vector4(),
    name:'Pond reflections '+(i+1),pond:null,pass:null,texture:null
  }));
  const basins=inputs.land.ponds.map(p=>{
    const bounds=new T.Box3();
    for(const k of p.cells){
      const x=(k%2049-1024)*1.25,z=(Math.floor(k/2049)-1024)*1.25;
      bounds.min.x=Math.min(bounds.min.x,x);bounds.max.x=Math.max(bounds.max.x,x+1.25);
      bounds.min.z=Math.min(bounds.min.z,z);bounds.max.z=Math.max(bounds.max.z,z+1.25);
    }
    bounds.min.y=bounds.max.y=p.level;
    return {p,bounds,distance:0};
  });
  function selectPonds(eye){
    nearby.length=0;
    viewVolume.setFromProjectionMatrix(vp,T.WebGPUCoordinateSystem,true);
    for(const basin of basins){
      const {p,bounds}=basin;
      const d=(eye.x-p.x)**2+(eye.z-p.z)**2+(eye.y-p.level)**2;
      if(d>=58*58||eye.y<=p.level||!viewVolume.intersectsBox(bounds))continue;
      basin.distance=Math.sqrt(d);
      nearby.push(basin);
    }
    nearby.sort((a,b)=>a.distance-b.distance);
    for(const [i,slot] of pondViews.entries()){
      const basin=nearby[i];
      slot.pond=basin&&pondScissor(basin.bounds,slot.rect)?basin.p:null;
      data[152+i]=slot.pond?.level??0;
      data[154+i]=slot.pond?1-T.MathUtils.smoothstep(basin.distance,48,58):0;
    }
  }
  function pondScissor(chosen,pondRect){
    // Clip fragment work to the pond plus ripple distortion and filter
    // taps. If it crosses the eye plane use the whole attachment.
    const {min,max}=chosen,{width,height}=mirrorTargets[0];
    let x0=1,y0=1,x1=0,y1=0;
    for(let i=0;i<4;i++){
      sample.set(i&1?max.x:min.x,min.y,i&2?max.z:min.z,1).applyMatrix4(vp);
      if(sample.w<=0){pondRect.set(0,0,width,height);return true;}
      const u=.5+.45*sample.x/sample.w,v=.5+.45*sample.y/sample.w;
      x0=Math.min(x0,u);y0=Math.min(y0,v);x1=Math.max(x1,u);y1=Math.max(y1,v);
    }
    const left=Math.max(0,Math.floor((x0-.04)*width)-2),top=Math.max(0,Math.floor((y0-.06)*height)-4);
    const right=Math.min(width,Math.ceil((x1+.04)*width)+2),bottom=Math.min(height,Math.ceil((y1+.06)*height)+4);
    if(left>=right||top>=bottom)return false;
    pondRect.set(left,top,right-left,bottom-top);
    return true;
  }
  const dummy=gpuImage(device,1,1,'depth32float','Inactive shadow sampler').createView();
  const filter=device.createSampler({compare:'greater-equal',magFilter:'linear',minFilter:'linear'});
  let depth,velocity,visibility,full,cast,attachments,shadowPass;
  let shadowMaps=[];
  let w=0,h=0,side=0,frameId=0,priorClock=0,lastNight=0,lastFov=0,lastNear=0;
  const priorPosition=new T.Vector3(),priorRotation=new T.Quaternion();
  const vp=new T.Matrix4(),oldVP=new T.Matrix4(),matrix=new T.Matrix4();
  const solar=new T.OrthographicCamera(-1,1,1,-1,1,2200),target=new T.Vector3(),direction=new T.Vector3();
  solar.coordinateSystem=T.WebGPUCoordinateSystem;
  setDepthMode(solar,true);
  function resize(width,height,resolution){
    if(w!==width||h!==height){
      w=width;h=height;
      velocity?.destroy();depth?.destroy();
      velocity=gpuImage(device,w,h,'rg16float','Object motion');
      depth=gpuImage(device,w,h,'depth32float','Main depth');
      visibility=z.resize(w,h,depth);
    }
    side=resolution;lastFov=0;
    const sized=(old,width,height,format,label)=>{
      if(old?.width===width&&old.height===height&&old.format===format)return old;
      old?.destroy();
      return gpuImage(device,width,height,format,label);
    };
    const sizes=[side,Math.round(side*.75),side*.5];
    shadowMaps=sizes.map((n,i)=>sized(shadowMaps[i],n,n,'depth32float','Sun visibility '+i));
    const [sunView,middle,horizon]=shadowMaps.map(t=>t.createView());
    const common=buffer=>bind(device,globals,[{buffer},visibility,sunView,filter,...lights.bindings,middle,horizon]);
    full=common(uniforms);
    cast=castBuffers.map(buffer=>bind(device,globals,[{buffer},visibility,dummy,filter,...lights.bindings,dummy,dummy]));
    const motion=velocity.createView(),d=depth.createView();
    const ratio=Math.min(1,[512,800,1152,1536][frame.quality]/Math.max(w,h));
    const mw=Math.max(1,Math.round(w*ratio)),mh=Math.max(1,Math.round(h*ratio));
    mirrorTargets=['rgba16float','rg16float','depth32float'].map((fmt,i)=>sized(mirrorTargets[i],mw,mh,fmt,'Reflection '+i));
    const [waterColour,aux,waterDepth]=mirrorTargets.map(t=>t.createView());
    reflected=common(mirrorUniforms);
    for(const slot of pondViews){
      slot.group=common(slot.uniforms);
      slot.texture?.destroy();slot.texture=slot.pass=null;
    }
    mirrorPass={colorAttachments:[{view:waterColour,loadOp:'clear',storeOp:'store'},
      {view:aux,loadOp:'clear',storeOp:'discard'}],depthStencilAttachment:{
      view:waterDepth,depthClearValue:0,depthLoadOp:'clear',depthStoreOp:'discard'}};
    const colours=post.resize(w,h,motion,d,waterColour);
    const depthAttachment=(view,load)=>({view,depthClearValue:0,depthLoadOp:load,depthStoreOp:'store'});
    shadowPass=[sunView,middle,horizon].map(view=>({colorAttachments:[],depthStencilAttachment:depthAttachment(view,'clear')}));
    attachments=colours.map(color=>['clear','load'].map(loadOp=>({
      colorAttachments:[color,motion].map(view=>({view,loadOp,storeOp:'store'})),
      depthStencilAttachment:depthAttachment(d,loadOp)
    })));
  }
  const frame={...inputs,device,sunVolume:new T.Frustum(),mirrorVolume:new T.Frustum(),pondViews};
  function prepareMirror(level,volume,buffer){
    waterPlane.elements[13]=level*2;
    mirrorVP.multiplyMatrices(vp,waterPlane).premultiply(orientation);
    volume.setFromProjectionMatrix(mirrorVP,T.WebGPUCoordinateSystem,true);
    mirrorData.set(data);mirrorVP.toArray(mirrorData,0);mirrorVP.toArray(mirrorData,16);
    matrix.copy(mirrorVP).invert().toArray(mirrorData,32);
    mirrorData[65]=mirrorData[69]=level*2-camera.position.y;
    mirrorData[94]=-1; // reflected view, disable Hi-Z and clip below the bank
    mirrorData[107]=level;
    device.queue.writeBuffer(buffer,0,mirrorData);
  }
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
    // Keep the same pixel centres for geometry, motion and the mirror.
    // Edge smoothing happens in the resolve, before temporal accumulation.
    const pm=camera.projectionMatrix;
    const prior=previousProjection.elements;
    const check=valid&&movement<.52&&rotation>.9991&&frameId%13!==0&&
      prior[0]===pm.elements[0]&&prior[5]===pm.elements[5]&&prior[8]===0&&prior[9]===0;
    data.set([lastNear,prior[10],prior[14],prior[0]],148);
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
    // Only the high overview disables the river mirror. Turning the
    // camera cannot give the river's texture to an elevated pond.
    const plane=frame.plane=eye.y>380?-1:0;
    selectPonds(eye);
    position(light.moon,104,plane);
    data.set([settings.exposure,camera.userData.meadowFocus?camera.userData.stagRange:0,dt,+valid],108);
    if(light.night>.003)lights.update();
    device.queue.writeBuffer(uniforms,0,data);
    depthData.set(data);
    for(let i=1;i<=2;i++){
      depthData.set(data.subarray(96+i*16,112+i*16),48);
      device.queue.writeBuffer(castBuffers[i],0,depthData);
    }
    if(plane>=0)prepareMirror(0,frame.mirrorVolume,mirrorUniforms);
    let rebind=false;
    for(const slot of pondViews){
      if(slot.pond){
        prepareMirror(slot.pond.level,slot.volume,slot.uniforms);
        slot.lastUsed=frameId;
        if(slot.texture)continue;
        // The passes are sequential. Only the HDR colours must coexist.
        const {width,height}=mirrorTargets[0];
        slot.texture=gpuImage(device,width,height,'rgba16float',slot.name);
        const view=slot.texture.createView();
        slot.pass={colorAttachments:[{view,loadOp:'clear',storeOp:'store'},mirrorPass.colorAttachments[1]],
          depthStencilAttachment:mirrorPass.depthStencilAttachment};
        rebind=true;
      }else if(slot.texture&&frameId-slot.lastUsed>180){
        slot.texture.destroy();slot.texture=slot.pass=null;
        rebind=true;
      }
    }
    if(rebind)post.setPonds(...pondViews.map(slot=>slot.pass?.colorAttachments[0].view));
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
      ground.reflect(p);world.reflect(p);effects.reflect(p);
    },reflected);
    for(const slot of pondViews)if(slot.pond)pass(slot.name,slot.pass,p=>{
      const r=slot.rect;
      p.setScissorRect(r.x,r.y,r.z,r.w);
      ground.reflect(p,1);world.reflect(p,1);effects.reflect(p);
    },slot.group);
    const [clear,load]=attachments[frameId%2];
    pass('Terrain',clear,ground.draw);
    pass('Objects and wildlife',load,world.draw);
    pass('Meadow',load,grass.draw);
    pass('Trails and effects',load,effects.draw);
    pass('Depth pyramid',null,z.reduce,null);
    post.render(pass,surface.getCurrentTexture().createView(),frameId%2);
    timers.submit(encoder);
    meter.refresh(frame,{terrain:ground.stats,scene:world.stats,prairie:grass.stats});
    priorPosition.copy(eye);priorRotation.copy(camera.quaternion);oldVP.copy(vp);
    previousProjection.copy(pm);lastNear=camera.near;
    lastNight=light.night;priorClock=clock;lastFov=camera.fov;frameId++;
  }
  return {render,stats:{terrain:ground.stats,scene:world.stats,prairie:grass.stats,materials:images.stats}};
}
