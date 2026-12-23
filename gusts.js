import * as T from 'three';
import {foliageUniforms as fu,windGLSL} from './foliage.js';

// The compute side owns a 128 m periodic gust field and a moving window
// of 16,384 wild rye sites. Only the newest completed window is uploaded.
// Readback is asynchronous so the WebGL draw never waits on WebGPU.
const compute=`
struct Frame { eye:vec4f, forward:vec4f, origin:vec4f }
struct Field { gust:array<u32,16384>, blades:array<vec4f,16384> }
@group(0) @binding(0) var<uniform> frame:Frame;
@group(0) @binding(1) var<storage,read> terrain:array<u32>;
@group(0) @binding(2) var<storage,read_write> field:Field;
fn hash32(n:u32)->u32{
  var h=n*0x9e3779b9u;h=(h^(h>>16u))*0x21f0aaadu;
  return (h^(h>>15u))*0x735a2d97u;
}
fn rnd(n:u32)->f32{return f32(hash32(n)&0xffffffu)/16777216.;}
fn bed(p:vec2f)->f32{
  let q=vec2u(clamp(round(p*.8+1024.),vec2f(0.),vec2f(2048.)));
  let j=q.x+2049u*q.y;
  return f32((terrain[j>>1u]>>((j&1u)*16u))&65535u)/128.-64.;
}
@compute @workgroup_size(8,8)
fn gusts(@builtin(global_invocation_id) id:vec3u){
  let n=id.x+128u*id.y;
  let tau=6.2831853;
  let t=frame.eye.w;
  let p=vec2f(id.xy)*(tau/128.);
  let q=p-vec2f(.269,.108)*t;
  let eddy=sin(q.x*3.+q.y*4.-.32*t)+.47*cos(q.x*7.-q.y*5.+.69*t);
  let front=sin(q.x*6.+q.y*2.+eddy);
  let v=vec2f(.51*front+.2*sin(13.*q.x-9.*q.y+eddy),.5*eddy-.21*front);
  field.gust[n]=pack4x8unorm(vec4f(.5+.5*v,0.,1.));
  field.blades[n]=vec4f(0.);
  let grid=vec2i(frame.origin.xy)+vec2i(id.xy)-vec2i(64);
  let h=hash32(u32(grid.x*32003+grid.y));
  let xz=vec2f(grid)+vec2f(rnd(h),rnd(h+5u));
  let height=bed(xz);
  let position=vec3f(xz.x,height+.82,xz.y);
  let ray=position-frame.eye.xyz;
  let dist=length(ray);
  if(height<.48 || dist>60. || dot(ray,frame.forward.xyz)<frame.forward.w*dist-4.){return;}
  // Cull sites behind rising ground. A clearance margin keeps plants
  // visible at the lip of a ridge even where the ground is displaced.
  for(var j=2;j<=10;j++){
    let s=f32(j)/12.;
    if(bed(frame.eye.xz+s*ray.xz)>frame.eye.y+s*ray.y+1.65){return;}
  }
  field.blades[n]=vec4f(xz,height,rnd(h+13u));
}
`;

function rye(scene){
  const positions=[],colors=[],faces=[];
  const pt=(x,y,z,c)=>{positions.push(x,y,z);colors.push(...c);};
  const straw=[.41,.242,.065],oat=[.62,.426,.135],tip=[.83,.667,.295];
  for(let j=0;j<6;j++){
    const a=2.4*j,dx=Math.cos(a),dz=Math.sin(a),h=.64+.26*Math.sin(j*1.3);
    const blade=(v,w,c)=>{
      const u=positions.length/3,b=.036*j+.14*v*v;
      pt(b*dx-dz*w,h*v,b*dz+dx*w,c);pt(b*dx+dz*w,h*v,b*dz-dx*w,c);
      if(v>0)faces.push(u-2,u,u+1,u-2,u+1,u-1);
    };
    blade(0,.0028,[.082,.078,.018]);blade(.44,.0021,straw);blade(.82,.0016,straw);
    blade(.916,.0012,oat);blade(1.025,.00027,tip);
    // Alternating individual spikelets taper into hair-fine awns.
    for(let k=0;k<12;k++){
      const s=k%2?1:-1,f=k/12,v=.805+.193*f;
      const w=.0027*(1-.62*f),length=.029+.016*Math.sin(j*31+k);
      const add=(r,t,o,c)=>{
        const b=.036*j+.14*(v+t)*(v+t);
        pt(b*dx+o*dx-r*dz,(v+t)*h,b*dz+o*dz+r*dx,c);
      };
      const n=positions.length/3,offset=s*(.007-.002*f);
      add(0,0,0,straw);
      add(offset*.44-w,.016,.002,k%3===0?straw:oat);
      add(offset*.44+w,.016,.002,oat);
      add(offset,.033,.003,tip);
      add(offset*1.82,.041+length,.004,tip);
      faces.push(n,n+1,n+2,n+1,n+3,n+2,n+2,n+3,n+4);
    }
  }
  const geometry=new T.InstancedBufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const locations=new T.InstancedBufferAttribute(new Float32Array(16384*4),4);
  locations.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('site',locations);geometry.setIndex(faces);geometry.computeVertexNormals();
  geometry.instanceCount=0;
  const mat=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true});
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,fu);
    s.vertexShader=windGLSL+'attribute vec4 site;\n'+s.vertexShader.replace('#include <begin_vertex>',`
    float d=distance(site.xyz,elderEye);
    float h=site.w*(1.-smoothstep(40.,58.,d))*smoothstep(.33,.87,length(site.xz-elderEye.xz));
    vec3 transformed=site.xyz+position*h;
    transformed.xz+=elderWind(site.xyz)*.126*h*position.y*position.y;
    `);
    s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight=(outgoingLight+diffuseColor.rgb*directLight.color*.063)*vec3(.67,.66,.56);
      #include <opaque_fragment>
    `);
  };
  const mesh=new T.Mesh(geometry,mat);
  mesh.name='Wind • wild rye';mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.visible=false;
  (scene.getObjectByName('Ground cover')||scene).add(mesh);
  return {mesh,geometry,locations};
}

export function createGusts(scene,land){
  const forceGL=new URLSearchParams(location.search).get('renderer')==='webgl';
  const {mesh,geometry,locations}=rye(scene);
  const tex=new T.DataTexture(new Uint8Array(65536),128,128);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.magFilter=tex.minFilter=T.LinearFilter;
  tex.needsUpdate=true;fu.eddyField.value=tex;
  let node=null,mode='idle',busy=false,active=false,prev='',last=-100,seeded=false,ready=false;
  const forward=new T.Vector3();
  function fallback(reason){
    if(reason)console.warn('Wind field fallback',String(reason));
    mode='fallback';busy=false;seeded=false;fu.eddyMix.value=0;
  }
  function plant(x,z,seed,n){
    const cover=land.surfaceAt(x,z);
    if(cover.grass<.38||seed<.24||land.trailAt(x,z)>.02)return n;
    const tuft=.52+.29*Math.sin(x*1.15+Math.sin(z*.9))+.22*Math.cos(z*.59+x*.65);
    if(tuft<.32||seed<1.08-.81*tuft)return n;
    const y=(land.fineHeight||land.heightAt)(x,z);
    if(y<=land.pondLevelAt(x,z)+.18)return n;
    locations.setXYZW(n,x,y-.02,z,(.46+seed*.46)*(.69+tuft*.63));
    return n+1;
  }
  function commit(n){
    geometry.instanceCount=n;
    locations.clearUpdateRanges();locations.addUpdateRange(0,n*4);
    locations.needsUpdate=true;mesh.visible=active&&n>0;seeded=true;
  }
  async function init(){
    mode='loading';
    if(forceGL||!navigator.gpu)return fallback();
    const adapter=await navigator.gpu.requestAdapter();
    if(!adapter)return fallback();
    const device=await adapter.requestDevice();
    device.lost.then(i=>fallback(i.message));
    device.addEventListener('uncapturederror',e=>fallback(e.error.message));
    const module=device.createShaderModule({code:compute});
    const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'gusts'}});
    const U=GPUBufferUsage;
    const make=(size,usage)=>device.createBuffer({size,usage});
    const uniform=make(48,U.UNIFORM|U.COPY_DST);
    const bed=make((land.h.byteLength+3)&~3,U.STORAGE|U.COPY_DST);
    const heights=new Uint16Array(bed.size/2);heights.set(land.h);
    device.queue.writeBuffer(bed,0,heights);
    const out=make(65536*5,U.STORAGE|U.COPY_SRC),read=make(out.size,U.MAP_READ|U.COPY_DST);
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[uniform,bed,out].map((buffer,binding)=>({binding,resource:{buffer}}))});
    node=async (values)=>{
      busy=true;
      device.queue.writeBuffer(uniform,0,values);
      const cmd=device.createCommandEncoder(),pass=cmd.beginComputePass();
      pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(16,16);pass.end();
      cmd.copyBufferToBuffer(out,0,read,0,out.size);device.queue.submit([cmd.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const data=read.getMappedRange();
      tex.image.data.set(new Uint8Array(data,0,65536));tex.needsUpdate=true;ready=true;
      const sites=new Float32Array(data,65536);
      let n=0;
      for(let i=0;i<sites.length;i+=4)if(sites[i+2]>.47)n=plant(sites[i],sites[i+1],sites[i+3],n);
      read.unmap();commit(n);busy=false;
    };
    mode='gpu';
  }
  return (camera,t,enable)=>{
    if(active!==enable){
      active=enable;mesh.visible=false;fu.eddyMix.value=0;seeded=false;last=-100;
    }
    if(!active)return;
    if(mode==='idle')init().catch(fallback);
    const p=camera.position,x=Math.floor(p.x),z=Math.floor(p.z);
    camera.getWorldDirection(forward);
    const key=[x,z,Math.floor(p.y),Math.round(12*forward.x),Math.round(12*forward.z),Math.round(12*forward.y)].join(',');
    if(mode==='gpu'){
      if(ready)fu.eddyMix.value=Math.min(.44,fu.eddyMix.value+.036);
      if(busy||seeded&&key===prev&&Math.abs(t-last)<.036)return;
      prev=key;last=t;
      const cos=Math.cos(Math.atan(Math.tan(camera.fov*Math.PI/360)*Math.hypot(1,camera.aspect))+.32);
      node(new Float32Array([p.x,p.y,p.z,t,forward.x,forward.y,forward.z,cos,x,z,0,0])).catch(fallback);
    }else if(mode==='fallback'&&(!seeded||prev!==key)){
      prev=key;let n=0;
      const rand=i=>{let m=Math.imul(i,0x9e3779b9);m=Math.imul(m^(m>>>16),0x21f0aaad);return (Math.imul(m^(m>>>15),0x735a2d97)&0xffffff)/16777216;};
      for(let u=x-60;u<x+60;u++)for(let v=z-60;v<z+60;v++){
        if((x-u)**2+(z-v)**2>3600)continue;
        const h=Math.floor(rand(u*32003+v)*16777216);
        n=plant(u+rand(h),v+rand(h+5),rand(h+13),n);
      }
      commit(n);
    }
  };
}
