import {eveningWGSL} from './gpuSky.js';
import {gpuWaves,waterWGSL,waterSurfaceWGSL} from './gpuWater.js';
import {code,bind,gpuImage} from './gpuShared.js';

const fullscreen=`
@vertex fn full(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{
  return vec4f(f32((i<<1u)&2u)*2.-1.,1.-f32(i&2u)*2.,0.,1.);
}
fn lum(c:vec3f)->f32{return dot(c,vec3f(.2126,.7152,.0722));}
fn rnd(p:vec2f)->f32{return fract(52.982*fract(dot(p,vec2f(.06711056,.00583715))));}
`;
const lighting=code+fullscreen+`
@group(1) @binding(0) var sceneColour:texture_2d<f32>;
@group(1) @binding(1) var depth:texture_depth_2d;
@group(1) @binding(2) var clouds:texture_2d<f32>;
@group(1) @binding(3) var lunar:texture_2d<f32>;
@group(1) @binding(4) var repeatS:sampler;
${waterSurfaceWGSL}
@group(1) @binding(5) var<uniform> water:Water;
@group(1) @binding(6) var waterClamp:sampler;
@group(1) @binding(7) var shoreMirror:texture_2d<f32>;
@group(1) @binding(8) var coastSurvey:texture_2d<f32>;
@group(1) @binding(9) var waves:texture_2d<f32>;
@group(1) @binding(11) var pondMirror:texture_2d<f32>;
@group(1) @binding(12) var secondPondMirror:texture_2d<f32>;
${eveningWGSL}
fn skyRadiance(d:vec3f)->vec3f{
  if(g.sun.w>=1.){return starlight(d);}
  let e=asin(clamp(d.y,0.,1.));
  let f=vec2f(-.915,.404);
  let ang=atan2(dot(d.xz,vec2f(-f.y,f.x)),dot(d.xz,f));
  let v=e+.203*sin(min(1.,e/.635)*1.570796)*(1.-smoothstep(.87,1.58,e));
  let u=.595+ang*.15915494+sin(g.eye.w*.013)*.012;
  var cloud=pow(textureSampleLevel(clouds,repeatS,vec2f(u,clamp(1.-v*.63661977,.003,.997)),.2).rgb,vec3f(3.03))*8.;
  let glow=clamp(dot(d,water.solar.xyz),0.,1.);
  let gold=g.wind.x;
  let horizon=exp(-max(0.,d.y)*5.6);
  let lowSun=smoothstep(1.15,4.3,abs(g.key.w-12.));
  cloud*=1./(1.+max(0.,cloud.g-1.25)*.52*(1.-pow(glow,12.)));
  var sky=mix(mix(vec3f(.12,.34,.65),vec3f(.67,.86,1.06),horizon),cloud*vec3f(.65,.8,1.04),.68);
  sky+=vec3f(1.,.76,.42)*pow(glow,7.)*.76;
  sky*=mix(vec3f(1.),vec3f(1.16,1.04,.94),lowSun*(.27+.73*horizon));
  sky=mix(mix(vec3f(.87,1.04,1.14),vec3f(1.16,1.02,.86),lowSun),sky,smoothstep(-.04,.136,d.y));
  sky=mix(sky,sky*vec3f(1.,.67,.54)+vec3f(.51,.22,.105)*horizon,gold);
  let low=1.-smoothstep(-.05,.28,water.solar.y);
  let embers=exp(-abs(d.y-.069)*5.)*(.19+.81*pow(glow,3.));
  let lit=clamp(cloud.g*.8,.16,1.);
  var dusk=sky*mix(vec3f(.105,.15,.32),vec3f(.5,.24,.27),horizon);
  dusk+=vec3f(1.45,.328,.077)*embers*(.44+lit);
  dusk+=vec3f(.36,.093,.109)*lit*exp(-abs(d.y-.26)*4.);
  sky=mix(sky,dusk,low);
  let discColor=mix(vec3f(1.,.74,.38),vec3f(1.,.32,.083),low);
  let disc=smoothstep(.999922,.99997,glow)*smoothstep(-.014,.014,water.solar.y);
  sky+=discColor*(pow(glow,137.)*1.35+pow(glow,1800.)*3.+disc*22.);
  if(g.sun.w<=0.){return sky;}
  return mix(sky,starlight(d),g.sun.w);
}
fn posAt(p:vec2i)->vec3f{
  let ndc=(vec2f(p)+.5)/g.size.xy*vec2f(2.,-2.)+vec2f(-1.,1.);
  let point=g.invVP*vec4f(ndc,textureLoad(depth,p,0),1.);
  return point.xyz/max(.000001,point.w);
}
fn mirrorColour(image:texture_2d<f32>,lookup:vec2f,distanceToPlane:f32)->vec4f{
  var reflected=textureSampleLevel(image,waterClamp,lookup,0.);
  // Integrate a small vertical footprint across ripples so the skyline
  // breaks into soft ribbons instead of single-pixel sparkles.
  if(g.sky.w>.5){
    let footprint=vec2f(.47,1.05+1.9*smoothstep(8.,78.,distanceToPlane))/vec2f(textureDimensions(image));
    let a=textureSampleLevel(image,waterClamp,lookup+footprint,0.);
    let b=textureSampleLevel(image,waterClamp,lookup-footprint,0.);
    if(g.sky.w>1.5){
      // Fill the gap between the outer taps so subpixel windows do not
      // switch on and off as ripples carry them through the footprint.
      let c=textureSampleLevel(image,waterClamp,lookup+.5*footprint,0.);
      let e=textureSampleLevel(image,waterClamp,lookup-.5*footprint,0.);
      reflected=.32*reflected+.14*(a+b)+.2*(c+e);
    }else{
      reflected=.46*reflected+.27*(a+b);
    }
  }
  return reflected;
}
// The reflected scene is rendered with vertically inverted clip space.
// The river and elevated pond use the same overscan and different images.
fn planarReflection(point:vec3f,slope:vec2f,slot:i32)->vec3f{
  let delta=point-g.eye.xyz;
  let distanceToPlane=length(delta);
  let q=g.vp*vec4f(point,1.);
  let screen=q.xy/q.w*.5+.5;
  let offset=select(vec2f(.101,-.228)*(.58+.40*exp(-.004*distanceToPlane)),vec2f(.144,-.25),slot>0);
  let lookup=(screen-.5+offset*slope)*.9+.5;
  var reflected:vec4f;
  if(slot==2){reflected=mirrorColour(secondPondMirror,lookup,distanceToPlane);}
  else if(slot==1){reflected=mirrorColour(pondMirror,lookup,distanceToPlane);}
  else{reflected=mirrorColour(shoreMirror,lookup,distanceToPlane);}
  let normal=normalize(vec3f(slope.x,1.,slope.y));
  let sky=skyRadiance(reflect(normalize(delta),normal));
  let behind=reflected.rgb+sky*(1.-saturate(reflected.a));
  return behind;
}
fn bedDepth(point:vec3f)->f32{
  let grid=clamp(point.xz*.8+1024.,vec2f(0.),vec2f(2048.));
  let lo=min(vec2i(grid),vec2i(2047));
  let f=grid-vec2f(lo);
  let a=textureLoad(coastSurvey,lo,0).rg;
  let b=textureLoad(coastSurvey,lo+vec2i(1,0),0).rg;
  let c=textureLoad(coastSurvey,lo+vec2i(0,1),0).rg;
  let d=textureLoad(coastSurvey,lo+vec2i(1),0).rg;
  let raw=select(d+(c-d)*(1.-f.x)+(b-d)*(1.-f.y),a+(b-a)*f.x+(c-a)*f.y,f.x+f.y<1.);
  return max(0.,point.y+64.-dot(raw,vec2f(510.,255./128.)));
}
${waterWGSL}
@fragment fn fs(@builtin(position) at:vec4f)->@location(0) vec4f{
  let p=vec2i(at.xy);
  let world=posAt(p);
  let ray=world-g.eye.xyz;
  let d=normalize(ray);
  let dist=length(ray);
  let sky=textureLoad(depth,p,0)==0.;
  let source=textureLoad(sceneColour,p,0).rgb;
  if(d.y<-.00001){
    let surface=waterSurface(world,d);
    let level=surface.level;
    if(world.y<level&&g.eye.y>level){
      let point=g.eye.xyz+d*((level-g.eye.y)/d.y);
      let depthBelow=bedDepth(point);
      return vec4f(liquid(point,d,source,depthBelow,surface.slot),-1.);
    }
  }
  if(sky){let overlay=textureLoad(sceneColour,p,0);return vec4f(skyRadiance(d)*(1.-overlay.a)+overlay.rgb,0.);}
  var rgb=source;

  if(g.sky.w>.5&&dist<160.){
    let r=rnd(at.xy+fract(g.size.w*.618)*8.);
    var h=vec2f(cos(r*6.283),sin(r*6.283));
    var ao=0.;var bounce=vec3f(0.);
    let radius=clamp(g.size.y*.074/(1.+.32*dist),3.,38.);
    for(var i=0;i<12;i++){
      let tap=clamp(p+vec2i(round(h*(1.+radius*pow((f32(i)+r)/12.,2.)))),vec2i(0),vec2i(g.size.xy)-1);
      let dv=posAt(tap)-world;
      let len=max(.001,length(dv));
      let w=(1.-smoothstep(.14,2.4,len))*smoothstep(.014,.083,len);
      ao+=w*max(0.,dot(-d,dv)/len-.38);
      bounce+=w*min(vec3f(1.41),textureLoad(sceneColour,tap,0).rgb);
      h=mat2x2f(-.73737,.67549,-.67549,-.73737)*h;
    }
    let weight=1.-smoothstep(61.,160.,dist);
    rgb=mix(rgb,rgb*max(.54,1.-ao*.097)+.023*bounce*sqrt(clamp(source,vec3f(.025),vec3f(1.))),weight);
  }
  if(g.sky.w>2.5 && g.sun.w<.96){
    let facing=max(0.,dot(d,g.sun.xyz));
    let lengthRay=min(230.,dist);
    var scatter=0.;
    for(var j=0;j<10;j++){
      let x=(f32(j)+rnd(at.xy))*.1;
      let w=g.eye.xyz+d*(lengthRay*x*x);
      let light=shadeAt(w);
      scatter+=light*x*exp(-.018*max(0.,w.y));
    }
    rgb+=scatter*lengthRay*g.key.rgb*(.000003+.000061*pow(facing,12.));
  }
  return vec4f(max(vec3f(0.),rgb),1.);
}
`;

const blend=code+fullscreen+`
@group(1) @binding(0) var lit:texture_2d<f32>;
@group(1) @binding(1) var depth:texture_depth_2d;
@group(1) @binding(2) var flow:texture_2d<f32>;
@group(1) @binding(3) var history:texture_2d<f32>;
@group(1) @binding(4) var smoothS:sampler;
fn linearDepth(z:f32)->f32{return g.clip.x*g.clip.y/(g.clip.x+(g.clip.y-g.clip.x)*z);}
@fragment fn fs(@builtin(position) at:vec4f)->@location(0) vec4f{
  let p=vec2i(at.xy);let uv=at.xy/g.size.xy;
  let now=textureLoad(lit,p,0);
  let z=textureLoad(depth,p,0);
  let distance=linearDepth(z);
  let motion=textureLoad(flow,p,0).xy;
  let prev=uv-motion;
  let old=textureSampleLevel(history,smoothS,prev,0.);
  let limit=vec2i(g.size.xy)-1;
  var sum=vec3f(0.);var sq=vec3f(0.);var gradient=vec2f(0.);
  for(var y=-1;y<2;y++){for(var x=-1;x<2;x++){
    let t=textureLoad(lit,clamp(p+vec2i(x,y),vec2i(0),limit),0).rgb;
    sum+=t;sq+=t*t;
    gradient+=vec2f(f32(x),f32(y))*sqrt(max(0.,lum(t)));
  }}
  let mean=sum/9.;
  let dev=sqrt(max(vec3f(.000001),sq/9.-mean*mean));
  // Smooth stair steps along the edge, preserving details across it.
  // Very thin foliage has little coherent gradient. Use a bounded fraction
  // of the neighbourhood mean on these isolated samples instead.
  let contrast=lum(dev)/(.038+lum(mean));
  let edge=smoothstep(.085,.43,contrast);
  var current=now.rgb;
  if(g.sky.w==0.){
    current=mix(current,mean,.27*smoothstep(.028,.26,lum(dev)));
  }else if(edge>.001){
    let magnitude=length(gradient);
    let tangent=vec2f(-gradient.y,gradient.x)*(.95/max(.001,magnitude))/g.size.xy;
    let a=textureSampleLevel(lit,smoothS,uv+tangent,0.).rgb;
    let b=textureSampleLevel(lit,smoothS,uv-tangent,0.).rgb;
    let isolated=smoothstep(.52,1.85,abs(lum(current-mean))/max(.001,lum(dev)));
    let along=mix(current,(a+b)*.5,.64*smoothstep(.04,.28,magnitude));
    // Preserve a bright point's core and spread a little of its light to
    // neighbouring pixels, including when its footprint is below one pixel.
    let core=smoothstep(.055,.43,lum(current-mean));
    current=mix(current,mix(along,mean,.12+.34*isolated),edge*(1.-.54*core));
  }
  let prior=clamp(old.rgb,mean-dev*1.65-.002,mean+dev*1.65+.002);
  let expected=g.prevVP*(g.invVP*vec4f(uv*vec2f(2.,-2.)+vec2f(-1.,1.),z,1.));
  let dz=abs(exp2(old.a*14.)-1.-expected.w*distance)/max(distance,1.);
  var trust=g.lens.w*(1.-smoothstep(.016,.085,dz));
  if(any(abs(prev-.5)>vec2f(.499))||now.a<=0.||g.sky.w==0.){trust=0.;}
  let pixels=length(motion*g.size.xy);
  let change=abs(lum(prior)-lum(current));
  let amount=trust*mix(.907,.51,smoothstep(.6,21.,pixels))*(1.-.74*smoothstep(.069,.67,change));
  let color=mix(current,prior,amount);
  return vec4f(color,log2(1.+distance)/14.);
}
`;
const display=code+fullscreen+`
@group(1) @binding(0) var inputFrame:texture_2d<f32>;
@group(1) @binding(1) var clampS:sampler;
@group(1) @binding(2) var<storage,read> exposure:array<f32>;
fn film(x:vec3f)->vec3f{
  let c=max(vec3f(0.),x);
  return clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),vec3f(0.),vec3f(1.));
}
@fragment fn fs(@builtin(position) at:vec4f)->@location(0) vec4f{
  let uv=at.xy/g.size.xy;
  let base=textureLoad(inputFrame,vec2i(at.xy),0);
  var color=base.rgb;
  if(g.lens.y>0.){
    let focus=g.lens.y;
    let z=exp2(base.a*14.)-1.;
    let px=min(2.65,abs(1./max(.12,z)-1./focus)*3.4)*clamp(.000926*g.size.y,.76,2.25);
    if(px>.2){
      var v=vec2f(.86,.51);var acc=base.rgb*1.6;var total=1.6;
      for(var i=0;i<10;i++){
        let c=textureSampleLevel(inputFrame,clampS,uv+v*px*sqrt((f32(i)+.5)*.1)/g.size.xy,0.);
        let w=1.-.91*smoothstep(.04,.29,abs(1./max(.1,exp2(c.a*14.)-1.)-1./z));
        acc+=c.rgb*w;total+=w;
        v=mat2x2f(-.73737,.67549,-.67549,-.73737)*v;
      }
      color=mix(color,acc/total,smoothstep(.2,.76,px));
    }
  }
  let grey=lum(color);
  let sunlight=(1.-g.sun.w)*smoothstep(.95,4.12,abs(g.key.w-12.));
  color=mix(vec3f(grey),color,.922);
  // Warmer reflected sunlight falls on the midtones, with a neutral
  // shoulder for bright clouds and a cool foot for deep shade.
  let bounce=sunlight*smoothstep(.009,.14,grey)*(1.-.66*smoothstep(.38,1.8,grey));
  color*=mix(vec3f(1.),vec3f(1.084,1.036,.959),bounce);
  color+=vec3f(.009,.0048,.0014)*sunlight;
  color*=mix(vec3f(.92,.98,1.076),vec3f(1.023,1.005,.993),smoothstep(.035,.42,grey));
  color+=vec3f(.003,.0045,.006);
  let vignette=1.046-.32*dot(uv-.5,uv-.5);
  let out=film(color*vignette*g.lens.x*exposure[0]);
  return vec4f(pow(out,vec3f(1./2.2))+(rnd(at.xy)-.5)/255.,1.);
}
`;
const meter=code+`
@group(1) @binding(0) var image:texture_2d<f32>;
@group(1) @binding(1) var<storage,read_write> luminance:array<f32>;
var<workgroup> values:array<f32,256>;
@compute @workgroup_size(16,16) fn main(@builtin(local_invocation_index) i:u32,@builtin(local_invocation_id) id:vec3u){
  let p=(vec2f(id.xy)+.5)/16.;
  let rgb=textureLoad(image,vec2i((p*.79+.105)*g.size.xy),0).rgb;
  values[i]=log2(clamp(dot(rgb,vec3f(.2126,.7152,.0722)),.006,2.6));
  workgroupBarrier();
  for(var w=128u;w>0u;w/=2u){
    if(i<w){values[i]+=values[i+w];}
    workgroupBarrier();
  }
  if(i==0u){
    let desired=mix(clamp(.177/exp2(values[0]/256.),.70,1.49),1.,g.sun.w);
    let gain=select(1.,1.-exp(-2.8*g.lens.z),g.lens.w>.5);
    luminance[0]=mix(luminance[0],desired,gain);
  }
}
`;
export function postProcess(device,globals,images,scene,format,survey,effects){
  const waves=gpuWaves(device).createView();
  const env=scene.children.find(x=>x.material?.uniforms?.clouds).material.uniforms;
  const linear=device.createSampler({magFilter:'linear',minFilter:'linear'});
  const clouds=images.view(env.clouds.value),moon=images.view(env.moonMap.value);
  const noise=images.view(env.skyNoise.value);
  const pools=new Float32Array(228),masks=new Uint32Array(pools.buffer,384,128);
  let basins;
  const water=device.createBuffer({size:pools.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const ev=device.createBuffer({size:16,usage:GPUBufferUsage.STORAGE});
  function pipeline(label,src,types,target='rgba16float'){
    const compute=target===null;
    const layout=device.createBindGroupLayout({entries:types.map((type,binding)=>({
      binding,visibility:compute?GPUShaderStage.COMPUTE:GPUShaderStage.FRAGMENT,
      ...(type==='sampler'?{sampler:{}}:type==='volume'?{texture:{viewDimension:'3d'}}:type==='float'||type==='depth'?{texture:{sampleType:type}}:{buffer:{type}})
    }))});
    const module=device.createShaderModule({label,code:src});
    const pl=device.createPipelineLayout({bindGroupLayouts:[globals,layout]});
    const pipe=compute?device.createComputePipeline({label,layout:pl,compute:{module}}):
      device.createRenderPipeline({label,layout:pl,vertex:{module},fragment:{module,targets:[{format:target}]}});
    return {pipe,inputs:resources=>bind(device,layout,resources)};
  }

  const atmosphere=pipeline('Aerial perspective, contact and water',lighting,['float','depth','float','float','sampler','uniform','sampler','float','float','float','float','float','float']);
  const history=pipeline('Reproject motion and clamp history',blend,['float','depth','float','float','sampler']);
  const adapt=pipeline('Exposure adaptation',meter,['float','storage'],null);
  const film=pipeline('Focus and output transfer',display,['float','sampler','read-only-storage'],format);
  let targets=[],views,illumination,resolve,finish,expose,bindWater;
  const drops=[],next=new WeakMap();
  function update({camera,land,woodland,clock,light,pondViews}){
    pools.fill(0);light.solar.toArray(pools,224);
    basins??=land.ponds.map(p=>{
      const x=Math.min(...p.cells.map(k=>k%2049)),z=Math.min(...p.cells.map(k=>Math.floor(k/2049)));
      const bits=new Uint32Array(8);
      for(const k of p.cells){
        const u=k%2049-x,v=Math.floor(k/2049)-z;
        if(u>=16||v>=16)throw Error('Pond exceeds shoreline tile');
        const bit=u+16*v;bits[bit>>>5]|=1<<(bit&31);
      }
      return {p,x:x-1024,z:z-1024,bits};
    });
    // Select nearby catchments in view, keeping the nearest bank stable
    // if the flight path brings many ponds into the same valley.
    const m=camera.matrixWorldInverse.elements;
    for(const b of basins){
      const dx=b.p.x-camera.position.x,dz=b.p.z-camera.position.z,dy=b.p.level-camera.position.y;
      b.dist=dx*dx+dz*dz;
      if(dx*m[2]+dy*m[6]+dz*m[10]>10)b.dist=Infinity;
    }
    basins.sort((a,b)=>a.dist-b.dist);
    let i=0;
    for(const basin of basins){
      const {p,x,z,bits}=basin;
      if(basin.dist>650**2)break;
      // Store the actual pond identity with its wet-cell mask. Matching by
      // elevation alone can accidentally reflect a different body of water.
      const slot=p===pondViews[0].pond?1:p===pondViews[1].pond?2:0;
      pools.set([x,p.level,z,1+slot],i);masks.set(bits,i*2);
      i+=4;if(i>=64)break;
    }
    for(const a of woodland.life.animals){
      const p=a.food;
      if(a.state!=='drink'||!Number.isFinite(p?.edgeX)||clock<(next.get(a)||0))continue;
      next.set(a,clock+.95);drops.push([p.edgeX+p.dx*.14,p.edgeZ+p.dz*.14,p.level||0,clock]);
    }
    while(drops.length&&(drops.length>8||clock-drops[0][3]>2.35))drops.shift();
    drops.forEach(([x,z,y,t],i)=>pools.set([x,z,y,clock-t],64+i*4));
    device.queue.writeBuffer(water,0,pools);
  }
  function resize(w,h,flow,depth,mirror){
    if(targets[0]?.width!==w||targets[0]?.height!==h){
      targets.forEach(t=>t.destroy());
      targets=['Lighting','Temporal A','Temporal B'].map(label=>gpuImage(device,w,h,'rgba16float',label));
      views=targets.map(t=>t.createView());
    }
    // The current history slot is free until resolve. Render the scene there,
    // consume it in lighting, then resolve into it from the opposite slot.
    const [base,...colours]=views;
    effects.bindSmoke(depth,water);
    bindWater=(pond=mirror,second=mirror)=>{
      illumination=colours.map(colour=>atmosphere.inputs([colour,depth,clouds,moon,images.sampler,{buffer:water},linear,mirror,survey,waves,noise,pond,second]));
    };
    bindWater();
    expose=adapt.inputs([base,{buffer:ev}]);
    resolve=[0,1].map(i=>history.inputs([base,depth,flow,views[2-i],linear]));
    finish=[0,1].map(i=>film.inputs([views[1+i],linear,{buffer:ev}]));
    return colours;
  }
  function render(pass,view,index){
    const draw=(name,dest,m,set)=>pass(name,{colorAttachments:[{view:dest,loadOp:'clear',storeOp:'store'}]},p=>{
      p.setPipeline(m.pipe);p.setBindGroup(1,set);p.draw(3);
    });
    // Composite smoke onto the finished HDR background before metering
    // and temporal reconstruction, without another fullscreen pass.
    pass('Water and atmosphere',{colorAttachments:[{view:views[0],loadOp:'clear',storeOp:'store'}]},p=>{
      p.setPipeline(atmosphere.pipe);p.setBindGroup(1,illumination[index]);p.draw(3);
      effects.drawSmoke(p);
    });
    pass('Metering',null,p=>{p.setPipeline(adapt.pipe);p.setBindGroup(1,expose);p.dispatchWorkgroups(1);});
    draw('Temporal resolve',views[index+1],history,resolve[index]);
    draw('Lens and tone curve',view,film,finish[index]);
  }
  return {resize,update,render,setPonds:(first,second)=>bindWater(first,second)};
}
