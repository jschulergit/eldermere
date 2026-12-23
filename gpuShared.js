import {townIrradiance,villageIrradiance} from './lamps.js';

export function illuminationFields(device){
  function uploadLight(texture,volume){
    const {data,width,height,depth=1}=texture.image;
    const size=[width,height,depth];
    const image=device.createTexture({label:volume?'Town irradiance':'Village irradiance',
      size,dimension:volume?'3d':'2d',format:volume?'r8unorm':'rg8unorm',
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
    device.queue.writeTexture({texture:image},data,{bytesPerRow:width*(volume?1:2),rowsPerImage:height},size);
    return image.createView();
  }
  const streets=uploadLight(townIrradiance,true),villages=uploadLight(villageIrradiance,false);
  return [streets,villages,device.createSampler({magFilter:'linear',minFilter:'linear'})];
}

// Coordinates are metres, Y up, reverse Z in [0,1]. Clip matrices include
// the temporal sample offset. Motion is screen UV this frame minus last.
export const code=`
struct View {
  vp:mat4x4f, prevVP:mat4x4f, invVP:mat4x4f, shadowVP:mat4x4f,
  eye:vec4f, lastEye:vec4f, sun:vec4f, key:vec4f,
  sky:vec4f, ground:vec4f, fog:vec4f, size:vec4f,
  clip:vec4f, wind:vec4f, moon:vec4f, lens:vec4f,
  midVP:mat4x4f, farVP:mat4x4f, cascade:vec4f
}
@group(0) @binding(0) var<uniform> g:View;
@group(0) @binding(1) var minDepth:texture_2d<f32>;
@group(0) @binding(2) var sunDepth:texture_depth_2d;
@group(0) @binding(3) var shadowSampler:sampler_comparison;

@group(0) @binding(4) var streets:texture_3d<f32>;
@group(0) @binding(5) var villages:texture_2d<f32>;
@group(0) @binding(6) var lampSampler:sampler;
@group(0) @binding(7) var middleDepth:texture_depth_2d;
@group(0) @binding(8) var horizonDepth:texture_depth_2d;
// The volume stores the square root of the total irradiance. Estimate a
// direction from nearby samples and apply it to the *diffuse* material,
// so the dark sides of a lantern never turn into a second light source.
fn lamplight(p:vec3f,n:vec3f,albedo:vec3f)->vec3f{
  if(g.sun.w<.003){return vec3f(0.);}
  let uv=(p+vec3f(180.,2.,155.))/vec3f(372.,112.5,288.);
  var f=0.;
  var wrap=.64+.24*n.y;
  if(all(abs(uv-.5)<vec3f(.5))){
    f=textureSampleLevel(streets,lampSampler,uv,0.).r;
    if(f>.01){
      let stepN=n*vec3f(.75)/vec3f(372.,112.5,288.);
      let nearN=textureSampleLevel(streets,lampSampler,uv+stepN,0.).r;
      let farN=textureSampleLevel(streets,lampSampler,uv-stepN,0.).r;
      wrap=clamp(.53+2.7*(nearN-farN)+.095*n.y,.13,1.);
    }
  }else{
    let rural=textureSampleLevel(villages,lampSampler,p.xz/2560.+.5,0.).rg;
    f=rural.r*(1.-smoothstep(2.5,8.,abs(p.y-rural.g*127.5)));
  }
  let energy=3.4*f*f*wrap*g.sun.w;
  return vec3f(1.,.405,.115)*albedo*(energy/(1.+.38*energy));
}
fn velocity(now:vec4f,old:vec4f)->vec2f{
  return (now.xy/max(now.w,.0001)-old.xy/max(old.w,.0001))*vec2f(.5,-.5);
}
// The footprints overlap by a wide annulus, so no straight map edge is
// visible. Each inner disk is fully opaque before we omit its casters
// from the next layer. All taps are reverse-Z comparisons in light space.
fn solarCoverage(q:vec4f,inner:f32)->f32{
  let radius=length(q.xy);
  let depth=abs(2.*q.z-1.);
  return (1.-smoothstep(inner,.978,radius))*(1.-smoothstep(.88,.995,depth));
}
fn filteredSun(map:texture_depth_2d,q:vec4f,bias:f32)->f32{
  let uv=q.xy*vec2f(.5,-.5)+.5;
  let r=vec2f(.51)/vec2f(textureDimensions(map));
  let d=q.z+bias;
  var light=textureSampleCompareLevel(map,shadowSampler,uv+r,d);
  light+=textureSampleCompareLevel(map,shadowSampler,uv-r,d);
  light+=textureSampleCompareLevel(map,shadowSampler,uv+vec2f(-r.x,r.y),d);
  light+=textureSampleCompareLevel(map,shadowSampler,uv+vec2f(r.x,-r.y),d);
  return .25*light;
}
fn shadeAt(p:vec3f)->f32{
  let point=vec4f(p,1.);
  let q=g.shadowVP*point;
  let close=solarCoverage(q,.57);
  var sun=0.;
  if(close>0.){sun=filteredSun(sunDepth,q,g.clip.w)*close;}
  if(close>=1.){return sun;}
  let mid=g.midVP*point;
  let medium=solarCoverage(mid,.54);
  if(medium>0.){sun+=filteredSun(middleDepth,mid,g.cascade.z)*medium*(1.-close);}
  if(medium>=1.){return sun;}
  let far=g.farVP*point;
  let outer=solarCoverage(far,.48);
  var horizon=1.;
  if(outer>0.){horizon=mix(1.,filteredSun(horizonDepth,far,g.cascade.w),outer);}
  return sun+horizon*(1.-medium)*(1.-close);
}
fn haze(c:vec3f,p:vec3f)->vec3f{
  let r=length(p-g.eye.xyz)*g.fog.w;
  let fog=1.-exp(-r*(.246+.49*r));
  return mix(c,g.fog.rgb*mix(vec3f(.62,.71,.83),vec3f(1.),g.sun.w),fog);
}
// Test the full projected extent against up to four texels from the
// previous depth pyramid. A zero minimum means at least one sky sample.
// Ignore history on cuts, rapid motion, viewport changes or near clipping.
fn occluded(center:vec3f,radius:f32)->bool{
  if(g.size.z<.5){return false;}
  let c=g.prevVP*vec4f(center,1.);
  let r=radius+length(g.eye.xyz-g.lastEye.xyz)+.06;
  if(c.w<=r+g.clip.x){return false;}
  let ndc=c.xy/c.w;
  let dims=vec2f(textureDimensions(minDepth,0));
  let span=vec2f(.5)*r*(vec2f(g.clip.z*g.size.y/g.size.x,g.clip.z)+abs(ndc))/(c.w-r)+2./dims;
  let uv=.5+ndc*vec2f(.5,-.5);
  if(any(abs(uv-.5)+span>=vec2f(.499))){return false;}
  let px=2.*span*dims;
  let level=min(i32(textureNumLevels(minDepth))-1,i32(ceil(log2(max(px.x,px.y)))));
  let s=vec2f(textureDimensions(minDepth,level));
  let lo=vec2i((uv-span)*s);
  let hi=vec2i((uv+span)*s);
  let a=min(textureLoad(minDepth,lo,level).x,textureLoad(minDepth,hi,level).x);
  let b=min(textureLoad(minDepth,vec2i(hi.x,lo.y),level).x,textureLoad(minDepth,vec2i(lo.x,hi.y),level).x);
  let nearest=g.clip.x*g.clip.y/max(.0001,(c.w-r)*(g.clip.y-g.clip.x))-g.clip.x/(g.clip.y-g.clip.x);
  return min(a,b)>nearest*1.025+.0000002;
}
`;
export function globalLayout(device){
  const visibility=GPUShaderStage.VERTEX|GPUShaderStage.COMPUTE|GPUShaderStage.FRAGMENT;
  return device.createBindGroupLayout({label:'Shared camera, visibility and sunlight',entries:[
    {binding:0,visibility,buffer:{type:'uniform'}},
    {binding:1,visibility,texture:{sampleType:'unfilterable-float'}},
    {binding:2,visibility,texture:{sampleType:'depth'}},
    {binding:3,visibility,sampler:{type:'comparison'}},
    {binding:4,visibility:GPUShaderStage.FRAGMENT,texture:{viewDimension:'3d'}},
    {binding:5,visibility:GPUShaderStage.FRAGMENT,texture:{}},
    {binding:6,visibility:GPUShaderStage.FRAGMENT,sampler:{}},
    {binding:7,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:'depth'}},
    {binding:8,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:'depth'}}
  ]});
}
export const colourTargets=[{format:'rgba16float'},{format:'rg16float'}];
export const depthState={format:'depth32float',depthCompare:'greater-equal',depthWriteEnabled:true};
export const bind=(device,layout,resources)=>device.createBindGroup({layout,entries:resources.map((resource,binding)=>({binding,resource}))});
export function gpuBuffer(d,data,usage,label){
  const bytes=(data.byteLength+3)&~3;
  const b=d.createBuffer({label,size:Math.max(4,bytes),usage,mappedAtCreation:true});
  new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength));
  b.unmap();return b;
}
export function gpuImage(d,w,h,format,label,extra=0,mipLevelCount=1){
  return d.createTexture({label,size:[w,h],format,mipLevelCount,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT|extra});
}
export function inverseDepth(device){
  // Power-of-two mip chain. The first level reduces every covered source
  // pixel including the partial right and bottom edges of odd frame sizes.
  const shader=(start)=>device.createShaderModule({label:'Hi-Z reduction',code:`
    @group(0) @binding(0) var source:${start?'texture_depth_2d':'texture_2d<f32>'};
    @group(0) @binding(1) var dest:texture_storage_2d<r32float,write>;
    @compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id:vec3u){
      let d=textureDimensions(dest);
      if(any(id.xy>=d)){return;}
      let size=textureDimensions(source);
      let lo=id.xy*size/d;
      let hi=((id.xy+1u)*size+d-1u)/d;
      var z=1.;
      for(var j=lo.y;j<hi.y;j++){
        for(var i=lo.x;i<hi.x;i++){z=min(z,textureLoad(source,vec2u(i,j),0)${start?'':'.x'});}
      }
      textureStore(dest,id.xy,vec4f(z));
    }
  `});
  const passes=[true,false].map(start=>device.createComputePipeline({label:'Reverse-Z min pyramid',layout:'auto',compute:{module:shader(start)}}));
  let image,steps=[];
  return {
    resize(width,height,depth){
      image?.destroy();
      const pow=x=>2**Math.max(0,Math.floor(Math.log2(x))-1);
      let w=pow(width),h=pow(height);
      const levels=Math.log2(Math.max(w,h))+1;
      image=device.createTexture({label:'Previous frame visibility',size:[w,h],format:'r32float',mipLevelCount:levels,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING});
      steps=[];
      let src=depth.createView();
      for(let level=0;level<levels;level++){
        const dest=image.createView({baseMipLevel:level,mipLevelCount:1}),pipeline=passes[+!!level];
        steps.push({pipeline,group:bind(device,pipeline.getBindGroupLayout(0),[src,dest]),x:Math.ceil(w/8),y:Math.ceil(h/8)});
        src=dest;w=Math.max(1,w/2|0);h=Math.max(1,h/2|0);
      }
      return image.createView();
    },
    reduce(pass){for(const {pipeline,group,x,y} of steps){
      pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(x,y);
    }}
  };
}
