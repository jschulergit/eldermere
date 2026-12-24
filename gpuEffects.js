import {depthState,bind} from './gpuShared.js';
import {waterSurfaceWGSL} from './gpuWater.js';

// All these transparencies share a premultiplied HDR target. Emissive dust
// tips and lamp glows can add light without extinguishing the background.
// The motion and depth attachments retain the solid surface beneath them.
const overlays=`
struct Film {
  @builtin(position) clip:vec4f,
  @location(0) uv:vec2f,
  @location(1) color:vec4f,
  @location(2) detail:vec2f
}
fn quad(i:u32)->vec2f{
  let corners=array<vec2f,6>(vec2f(-.5,-.5),vec2f(.5,-.5),vec2f(-.5,.5),
    vec2f(-.5,.5),vec2f(.5,-.5),vec2f(.5,.5));
  return corners[i];
}
fn coated(p:vec3f,opacity:f32)->vec4f{
  return vec4f(p*opacity,opacity);
}
@vertex fn paw(@builtin(vertex_index) i:u32,@location(0) foot:vec4f,@location(1) hill:vec4f)->Film{
  let along=vec2f(sin(foot.w),cos(foot.w));
  let uv=quad(i);
  let delta=abs(hill.w)*(uv.y*along+vec2f(-along.y,along.x)*uv.x);
  let p=foot.xyz+vec3f(delta.x,dot(hill.xy,delta)+.009,delta.y);
  let distanceFade=1.-smoothstep(14.,26.,distance(p,g.eye.xyz));
  let strength=distanceFade*(1.-smoothstep(45.,85.,g.eye.w-hill.z));
  return Film(g.vp*vec4f(p,1.),uv,vec4f(0.),vec2f(hill.w,strength));
}
@fragment fn imprint(v:Film)->@location(0) vec4f{
  var p=v.uv;
  var r=0.;
  if(v.detail.x>0.){
    p.x=abs(p.x)-.116+.087*p.y;
    r=length(p*vec2f(2.4,1.));
    r=min(r,length((p-vec2f(.014,-.353))*vec2f(6.,5.)));
  }else{
    r=length((p+vec2f(0.,.1))*vec2f(1.,1.36));
    let x=abs(p.x);
    let toe=vec2f(min(abs(x-.102),abs(x-.29)),p.y-.224+x*.28);
    r=min(r,length(toe*vec2f(3.,2.6)));
  }
  let width=clamp(fwidth(r)*.46,.006,.12);
  let inside=1.-smoothstep(.254-width,.33+width,r);
  let earth=mix(vec3f(.193,.118,.049),vec3f(.023,.011,.006),inside);
  let alpha=v.detail.y*(1.-smoothstep(.32-width,.37+width,r))*(.43+inside*.15);
  return coated(earth*(1.-.947*g.sun.w),alpha);
}
@vertex fn underAnimal(@location(0) p:vec3f,@location(1) uv:vec2f)->Film{
  return Film(g.vp*vec4f(p,1.),uv,vec4f(0.),vec2f(0.));
}
@fragment fn shadeFloor(v:Film)->@location(0) vec4f{
  let d=length(v.uv-.5)*2.;
  let mask=.44*(1.-smoothstep(.03,1.,d));
  return coated(vec3f(.008,.0048,.003),mask);
}
@fragment fn underSill(v:Film)->@location(0) vec4f{
  let d=abs(v.uv-.5)*2.;
  let fade=1.-smoothstep(.1,1.,max(d.x,d.y));
  return coated(vec3f(.008,.005,.004),.41*fade);
}
@vertex fn reachable(@location(0) p:vec3f,@location(1) color:vec3f)->Film{
  let clip=g.vp*vec4f(p+vec3f(0.,.016,0.),1.);
  return Film(clip,vec2f(0.),coated(color,.34),vec2f(0.));
}
@vertex fn edge(@location(0) p:vec3f)->Film{
  let clip=g.vp*vec4f(p+vec3f(0.,.016,0.),1.);
  return Film(clip,vec2f(0.),coated(vec3f(.69,.88,.65),.52),vec2f(0.));
}
@fragment fn layer(v:Film)->@location(0) vec4f{return v.color;}

// The centre of a halo can be hidden while its soft edges protrude past
// the bank. Check both legs of the reflected path against the survey.
// The plane crossing gets its own sample even on long, shallow paths.
@group(1) @binding(1) var bankHeight:texture_2d<f32>;
@group(1) @binding(6) var bankSampler:sampler;
fn reflectedLamp(light:vec3f)->f32{
  let level=g.moon.w;
  let ray=light-g.eye.xyz;
  if(light.y<=level||g.eye.y>=level){return 0.;}
  let crossing=(level-g.eye.y)/ray.y;
  let steps=clamp(ceil(length(ray.xz)*.5),2.,96.);
  var clearance=1.;
  for(var i=0.;i<steps;i+=1.){
    let p=g.eye.xyz+ray*select(i/steps,crossing,i==0.);
    let h=textureSampleLevel(bankHeight,bankSampler,(p.xz*.8+1024.5)/2049.,0.).rg;
    let ground=dot(h,vec2f(510.,255./128.))-64.;
    clearance=min(clearance,level+abs(p.y-level)-ground);
    if(clearance<-.08){return 0.;}
  }
  return smoothstep(-.08,.16,clearance);
}

// A WebGPU point has a fixed one-pixel diameter. Generate each soft point
// as two clip-space triangles and retain its centre depth for occlusion.
@vertex fn mote(@builtin(vertex_index) i:u32,@location(0) point:vec4f,@location(1) extra:vec4f)->Film{
  let uv=quad(i);
  let kind=u32(point.w);
  var p=point.xyz;
  let t=g.eye.w;
  var age=0.;
  if(kind==0u){
    age=max(0.,t-extra.x);
    let u=clamp(age/1.75,0.,1.);
    p+=vec3f((.21+.24*extra.y)*age,.24*sqrt(age)+.135*u*extra.y,.21*extra.y*age);
  }
  let d=max(.01,distance(g.eye.xyz,p));
  if(kind==3u){
    let pull=select(mix(.29,.48,smoothstep(23.,85.,d)),.03,extra.z>0.);
    p=mix(p,g.eye.xyz,min(.24,pull/d));
  }
  if(kind==4u){p=mix(p,g.eye.xyz,min(.14,.036/d));}
  let clip=g.vp*vec4f(p,1.);
  let z=max(.1,clip.w);
  let resolution=clamp(g.size.y/960.,.72,2.8);
  let phase=dot(point.xyz,vec3f(1.18,.41,3.96));
  let flicker=.97+.035*sin(phase+t*6.24)+.025*sin(11.2*t);
  let fog=exp(-d*d*g.fog.w*g.fog.w);
  var rgba=vec4f(0.);
  var width=0.;
  var profile=phase;
  switch kind {
    case 0u:{
      let u=clamp(age/1.75,0.,1.);
      width=clamp((25.+204.*u)/max(1.,z),2.,144.)*resolution;
      let strength=(1.-.947*g.sun.w)*(.11+.06*extra.y)*(1.-u)*(1.-u)*smoothstep(0.,.045,u);
      rgba=coated(vec3f(.56,.38,.174),strength);
    }
    case 1u:{
      width=clamp((3.5+extra.x*5.)/z,1.25,6.5)*resolution;
      rgba=coated(vec3f(1.55,1.26,.76),extra.y);
    }
    case 2u:{
      width=clamp(6.+84./max(1.,z),8.,34.)*g.size.y*.00054*g.clip.z;
      let amber=mix(vec3f(1.,.38,.032),vec3f(1.,.79,.16),extra.y);
      rgba=vec4f(amber*extra.x,0.);
    }
    case 3u:{
      // Preserve the close halo. At range give the flame a stable angular
      // size and keep lit panes visible through the town's skyline LOD.
      let pane=extra.z>0.;
      let farGlow=select(smoothstep(28.,105.,d),smoothstep(80.,188.,d),pane);
      let diameter=select(38.*clamp(.9+.026*(extra.x-5.),.82,1.13),16.,pane)
        *clamp(g.size.y/1080.,.74,2.6)*mix(1.,.79,smoothstep(400.,1250.,d));
      width=max(clamp(g.size.y*.5*extra.x/z,4.,420.*resolution),diameter);
      profile=width/diameter;
      let mirror=g.size.z<0.;
      let closeGain=select((1.-farGlow)*mix(.15,.66,smoothstep(3.,32.,d))*smoothstep(.06,.63,d)*fog,0.,pane||mirror);
      let power=select(1.,.46*extra.z*mix(1.,.3,smoothstep(320.,960.,d)),pane);
      let reach=exp(-.19*d*d*g.fog.w*g.fog.w)*(1.-smoothstep(1050.,2100.,d));
      var visibility=select(1.,0.,mirror);
      if(mirror&&farGlow*reach>0.&&clip.w>0.&&all(abs(clip.xy)<clip.w*(1.+width/g.size.xy))){
        visibility=.55*reflectedLamp(point.xyz);
      }
      rgba=vec4f(closeGain,farGlow*power*reach*visibility,0.,0.)*extra.y*flicker;
    }
    case 4u:{
      let size=g.size.y*.5*extra.x/z;
      width=clamp(size,4.,420.*resolution);
      let fade=smoothstep(.4,3.3,size)*smoothstep(.06,.63,d)*fog;
      let color=vec3f(1.,.355,.079)*extra.y*flicker*fade;
      rgba=vec4f(color,0.);
    }
    default:{
      width=min(g.size.y*.79,g.size.y*.5*extra.x/z);
      let fade=fog*smoothstep(.02,.44,d);
      rgba=coated(vec3f(.77,.72,.625),extra.y*fade);
    }
  }
  let q=clip.xy+uv*2.*width/g.size.xy*clip.w;
  var out=vec4f(q,clip.zw);
  if(clip.w<=0.||width<.34||dot(rgba.rgb,rgba.rgb)<.0000001){out=vec4f(3.,3.,0.,1.);}
  return Film(out,uv,rgba,vec2f(point.w,profile));
}
@fragment fn illuminate(v:Film)->@location(0) vec4f{
  let kind=u32(round(v.detail.x));
  let radius=2.*length(v.uv);
  if(radius>=1.){discard;}
  let r2=radius*radius;
  var amount=0.;
  switch kind {
    case 0u:{
      let f=1.-smoothstep(.06,1.,radius);
      amount=f*f;
    }
    case 1u:{amount=1.-smoothstep(.12,1.,radius);}
    case 2u:{amount=2.6*exp(-73.75*r2)+.17*exp(-6.*r2);}
    case 3u:{
      let soft=max(0.,exp(-5.9*radius)-.003)+.55*exp(-112.*r2);
      let rr=r2*v.detail.y*v.detail.y;
      let flame=vec3f(5.6,2.32,.7)*exp(-116.*rr)
        +vec3f(.65,.19,.035)*exp(-20.*rr)
        +vec3f(.088,.023,.006)*max(0.,exp(-4.7*rr)-.0091);
      return vec4f(vec3f(1.,.355,.079)*v.color.x*soft+flame*v.color.y,0.);
    }
    case 4u:{amount=max(0.,exp(-4.3*radius)-.014)+.62*exp(-63.*r2);}
    default:{discard;}
  }
  return v.color*amount;
}

${waterSurfaceWGSL}
@group(2) @binding(0) var opaqueDepth:texture_depth_2d;
@group(2) @binding(1) var<uniform> water:Water;
@fragment fn smoke(v:Film)->@location(0) vec4f{
  let radius=2.*length(v.uv);
  if(radius>=1.){discard;}
  // Reverse Z. The opaque depth excludes water, so compare separately
  // with the surface along this pixel's ray, not the billboard centre.
  if(v.clip.z<textureLoad(opaqueDepth,vec2i(v.clip.xy),0)){discard;}
  let ndc=v.clip.xy/g.size.xy*vec2f(2.,-2.)+vec2f(-1.,1.);
  let h=g.invVP*vec4f(ndc,v.clip.z,1.);
  let world=h.xyz/h.w;
  let d=normalize(world-g.eye.xyz);
  if(d.y<-.00001){
    let level=waterSurface(world,d).level;
    if(world.y<level&&g.eye.y>level){discard;}
  }
  let phase=g.eye.w*.37+v.detail.y*.047;
  let wave=sin(v.uv.x*15.+phase)*cos(v.uv.y*13.+phase);
  let wisp=sin(dot(v.uv,vec2f(17.,24.))+phase*2.4);
  let billow=1.-smoothstep(.04,1.,radius+.08*wave+.043*wisp);
  return v.color*(billow*billow*(.79+.18*wave+.1*wisp));
}
`;

const motes=new Map([
  ['Hoof dust',0],['Drifting seeds and sunlit pollen',1],['Fireflies',2],
  ['Lantern halos',3],['Candlelight',4],['Hearth smoke',5]
]);
function visible(object){
  for(let o=object;o;o=o.parent)if(!o.visible)return false;
  return true;
}
function billboard(device,allocate,object,kind,pipe,terrain){
  const geo=object.geometry,{position,born,seedLight,glow,radius,diameter,color}=geo.attributes;
  const attribute=born||seedLight||glow||radius||diameter;
  const props=object.material;
  const records=new Float32Array(position.count*8);
  const buffer=allocate(object.name,records.byteLength);
  let priorVersion=-1,priorOpacity=-1,lastCount=-1,lastMatrix=null;
  let count=0;
  function update(){
    count=visible(object)?Math.min(geo.drawRange.count,position.count):0;
    if(!count)return;
    const version=position.version+(attribute?.version||0)+(color?.version||0);
    const opacity=props.opacity??1;
    if(version===priorVersion&&opacity===priorOpacity&&count===lastCount&&lastMatrix?.equals(object.matrixWorld))return;
    priorVersion=version;priorOpacity=opacity;lastCount=count;
    (lastMatrix??=object.matrixWorld.clone()).copy(object.matrixWorld);
    const m=object.matrixWorld.elements;
    for(let i=0,j=0;i<count;i++,j+=8){
      const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
      records[j]=m[0]*x+m[4]*y+m[8]*z+m[12];
      records[j+1]=m[1]*x+m[5]*y+m[9]*z+m[13];
      records[j+2]=m[2]*x+m[6]*y+m[10]*z+m[14];
      records[j+3]=kind;
      if(kind<=2){
        records[j+4]=attribute.getX(i);records[j+5]=attribute.getY(i);
      }else{
        records[j+4]=(attribute?.getX(i)??1)*props.size;
        records[j+5]=opacity*(color?.getW(i)??1);
        if(kind===3)records[j+6]=geo.attributes.windowGlow?.getX(i)??0;
      }
    }
    device.queue.writeBuffer(buffer,0,records,0,count*8);
  }
  function draw(pass){
    if(!count)return;
    pass.setPipeline(pipe);pass.setBindGroup(1,terrain);pass.setVertexBuffer(0,buffer);
    pass.draw(6,count);
  }
  return {update,draw};
}

// The path display already updates its dynamic mesh buffers. Transfer only
// changed attributes and honour the active portion of each trail or print.
function surface(device,allocate,object,attrs,pipe,instanced=false){
  const g=object.geometry;
  const fields=attrs.map(name=>{
    const field=g.attributes[name];
    return {field,version:-1,buffer:allocate(object.name||'Route surface',field.array.byteLength)};
  });
  let index,format;
  if(g.index){
    const src=g.index.array;
    index=allocate(object.name+' indices',src.byteLength,GPUBufferUsage.INDEX);
    device.queue.writeBuffer(index,0,src);
    format=src.BYTES_PER_ELEMENT===4?'uint32':'uint16';
  }
  let count=0;
  function update(){
    count=visible(object)?instanced?g.instanceCount:
      Math.min(g.drawRange.count,g.index?.count??g.attributes.position.count):0;
    if(!count)return;
    for(const attr of fields){
      const field=attr.field;
      if(attr.version===field.version)continue;
      attr.version=field.version;
      device.queue.writeBuffer(attr.buffer,0,field.array);
    }
  }
  function draw(pass){
    if(!count)return;
    pass.setPipeline(pipe);
    for(let i=0;i<fields.length;i++)pass.setVertexBuffer(i,fields[i].buffer);
    if(instanced)pass.draw(6,count);
    else if(index){pass.setIndexBuffer(index,format);pass.drawIndexed(count);}
    else pass.draw(count);
  }
  return {update,draw};
}

export async function gpuEffects({device,globals,scene,code,land}){
  const terrain=land.gpuTerrainFields;
  const module=device.createShaderModule({label:'Tracks, navigation and atmospheric particles',code:code+overlays});
  const layout=device.createPipelineLayout({bindGroupLayouts:[globals]});
  const moteLayout=device.createPipelineLayout({bindGroupLayouts:[globals,terrain.layout]});
  const smokeInputs=device.createBindGroupLayout({entries:[
    {binding:0,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:'depth'}},
    {binding:1,visibility:GPUShaderStage.FRAGMENT,buffer:{type:'uniform'}}
  ]});
  const smokeLayout=device.createPipelineLayout({bindGroupLayouts:[globals,terrain.layout,smokeInputs]});
  const blend={operation:'add',srcFactor:'one',dstFactor:'one-minus-src-alpha'};
  const targets=[{format:'rgba16float',blend:{color:blend,alpha:blend}},{format:'rg16float',writeMask:0}];
  function stream(n,shaderLocation=0,stepMode='vertex'){
    return {arrayStride:n*4,stepMode,attributes:[{format:'float32x'+n,shaderLocation,offset:0}]};
  }
  function stage(vertex,fragment,buffers,topology='triangle-list'){
    return device.createRenderPipelineAsync({label:vertex,layout:vertex==='mote'?moteLayout:layout,vertex:{module,entryPoint:vertex,buffers},
      fragment:{module,entryPoint:fragment,targets},primitive:{topology,cullMode:'none'},
      depthStencil:{...depthState,depthWriteEnabled:false}});
  }
  const pointBuffers=[{arrayStride:32,stepMode:'instance',attributes:[
    {format:'float32x4',shaderLocation:0,offset:0},{format:'float32x4',shaderLocation:1,offset:16}]}];
  const [points,smokePipe,footprints,contact,grid,wires,sill]=await Promise.all([
    stage('mote','illuminate',pointBuffers),
    // Preserve the sky and water alpha markers used by temporal resolve.
    device.createRenderPipelineAsync({label:'Hearth smoke',layout:smokeLayout,
      vertex:{module,entryPoint:'mote',buffers:pointBuffers},
      fragment:{module,entryPoint:'smoke',targets:[{...targets[0],
        writeMask:GPUColorWrite.RED|GPUColorWrite.GREEN|GPUColorWrite.BLUE}]}}),
    stage('paw','imprint',[stream(4,0,'instance'),stream(4,1,'instance')]),
    stage('underAnimal','shadeFloor',[stream(3),stream(2,1)]),
    stage('reachable','layer',[stream(3),stream(3,1)]),
    stage('edge','layer',[stream(3)],'line-list'),
    stage('underAnimal','underSill',[stream(3),stream(2,1)])
  ]);
  const buffers=[];
  const allocate=(label,size,usage=GPUBufferUsage.VERTEX)=>{
    const buffer=device.createBuffer({label,size:Math.max(4,(size+3)&~3),usage:usage|GPUBufferUsage.COPY_DST});
    buffers.push(buffer);return buffer;
  };
  const ground=[],air=[],lanterns=[],navigation=[],hidden=[],smoke=[];
  let smokeGroup;
  const omit=material=>{
    hidden.push([material,material.visible]);
    material.visible=false;
  };
  scene.traverse(o=>{
    if(o.isPoints&&motes.has(o.name)){
      const kind=motes.get(o.name);
      const batch=billboard(device,allocate,o,kind,kind===5?smokePipe:points,terrain.group);
      (kind===5?smoke:air).push(batch);
      if(kind===3)lanterns.push(batch);
    }else if(o.isMesh&&/ · (shade|sill)$/.test(o.name)&&o.geometry.attributes.uv){
      omit(o.material);
      ground.push(surface(device,allocate,o,['position','uv'],o.name.endsWith('sill')?sill:contact));
    }else if(o.name==='Wildlife contact shadows'){
      ground.push(surface(device,allocate,o,['position','uv'],contact));
    }else if(o.geometry?.attributes.foot){
      ground.push(surface(device,allocate,o,['foot','slopeAge'],footprints,true));
    }else if(o.parent?.name==='Wildlife routes'){
      if(o.isLineSegments)navigation.push(surface(device,allocate,o,['position'],wires));
      else if(o.isMesh&&o.geometry.attributes.color){
        // Keep route ribbons and goal markers in the opaque scene pass.
        omit(o.material);
        navigation.push(surface(device,allocate,o,['position','color'],grid));
      }
    }else if(o.isMesh&&o.name==='Butterflies'){
      // Nectar flights in gpuPrairie replace the original low-poly swarm.
      omit(o.material);
    }
  });
  const batches=[...ground,...air,...navigation];
  return {
    update(){for(const fx of batches)fx.update();for(const fx of smoke)fx.update();},
    bindSmoke(depth,water){smokeGroup=bind(device,smokeInputs,[depth,{buffer:water}]);},
    drawSmoke(pass){
      pass.setBindGroup(2,smokeGroup);
      for(const fx of smoke)fx.draw(pass);
    },
    draw(pass){for(const fx of batches)fx.draw(pass);},
    reflect(pass){for(const fx of lanterns)fx.draw(pass);},
    dispose(){
      for(const buffer of buffers)buffer.destroy();
      for(const [material,visible] of hidden)material.visible=visible;
    }
  };
}
