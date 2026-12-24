import {Group} from 'three';
import {foliageUniforms} from './foliage.js';
import {grasses,flowers,sheaf,seedhead,flower} from './pasturePlants.js';
import {pollinators} from './nectar.js';
import {germination} from './gpuGermination.js';
import {meadowDrifts,meadowReach,seedRetention,maxParcels,seedRadius} from './meadowDrifts.js';
import {meadowRaster} from './gpuBlades.js';
import {colourTargets,depthState,bind,gpuBuffer} from './gpuShared.js';
import {fieldWGSL} from './gpuTerrainMesh.js';

// reach, start of fade, sites per 8 m, width multiplier. Each band grows
// independently so approaching fine leaves overlap the coarser silhouette.
const bands=[
  [12,7,62,1],[27,18,32,1],[61,41,16,.91],[127,88,9,.78],
  [217,152,5,.73],[13,7,17,1],[33,20,17,1],[44,25,11,1]
];
const plantCount=10+flowers.length,batchCount=plantCount+3;
const rootBytes=48,visitorBytes=112;

// Keep the same absolute seeds across presets. A smaller budget examines
// fewer workgroups and retains a nested subset of the original clumps.
const retention=[
  [.08,.74,.87,.92,.9,.11,.34,.58],
  [.28,.82,.84,.94,.98,.46,.53,.72],
  [.63,.95,.96,1,1,.81,.78,.91],
  [1,1,1,1,1,1,1,1]
];
function recipes(quality){
  const rows=new Float32Array(4*(batchCount+2*bands.length+grasses.length+flowers.length+2*maxParcels));
  const ints=new Uint32Array(rows.buffer);
  let groups=0,sites=0,visitors=0;
  const cap=[];
  for(let i=0;i<bands.length;i++){
    const [radius,fade,count,width]=bands[i],rate=count/8;
    const budget=meadowReach[quality],keep=retention[quality][i];
    const r=radius*rate*1.05+2;
    const size=keep?2*Math.ceil((r*budget+1)/8):0;
    const scale=1+(1-budget)*.66+(1-keep)*.48;
    rows.set([groups,size,rate,radius*budget],4*(batchCount+i));
    rows.set([fade*budget,width*scale,keep,seedRetention[quality]],4*(batchCount+bands.length+i));
    groups+=size*size;
    cap.push(Math.ceil(Math.PI*r*r));
  }
  for(let i=0;i<batchCount;i++){
    const c=i<6?cap[i]:i<10?8704:i<plantCount?2048:128;
    ints.set([i<plantCount?sites:visitors,c,0,0],4*i);
    if(i<plantCount)sites+=c;
    else visitors+=c;
  }
  let cursor=(batchCount+bands.length*2)*4;
  function put(...v){rows.set(v,cursor);cursor+=v.length;}
  for(const [,height,width,bend,tint,ear] of grasses)put(height,width,bend,tint+4*ear);
  for(const [,height,habit] of flowers)put(height,(habit===1?.104:habit===2?.05:.02)+.009,0,0);
  const ring=Math.min(seedRadius,Math.ceil((44*meadowReach[quality]*1.05+1.1)/8));
  return {rows,ints,groups,sites,visitors,sourceOffset:cursor,ring};
}

function gardenMesh(upload){
  const args=new Uint32Array(batchCount*5);
  const plants=[...Array.from({length:6},(_,i)=>sheaf(i)),
    ...Array.from({length:4},(_,i)=>seedhead(i)),...flowers.map((_,i)=>flower(i))];
  // Reuse just the original mesh recipes. Nectar endpoints, wing poses and
  // draw counts all stay on the GPU, with no scene graph tick or readback.
  const helpers=new Group();
  pollinators(helpers);
  const creatures=helpers.children.map(c=>c.geometry);
  function pack(meshes,base){
    const field=base===0;
    const attributes=field?['position','normal','color','rachis']:['position','normal','color','fold'];
    const stride=field?13:10;
    const n=meshes.reduce((s,m)=>s+m.attributes.position.count,0);
    const k=meshes.reduce((s,m)=>s+(m.index?.count??m.attributes.position.count),0);
    const indices=new Uint32Array(k),vertices=new Float32Array(n*stride);
    let v=0,o=0;
    for(const [index,geometry] of meshes.entries()){
      const count=geometry.attributes.position.count,length=geometry.index?.count??count;
      args.set([length,0,o,v,0],(base+index)*5);
      if(geometry.index)indices.set(geometry.index.array,o);
      else for(let i=0;i<count;i++)indices[o+i]=i;
      let offset=0;
      for(const name of attributes){
        const attr=geometry.attributes[name]||(name==='fold'?geometry.attributes.glimmer:null);
        if(!attr){offset+=3;continue;}
        const {array,itemSize:size}=attr;
        for(let i=0;i<count;i++)for(let j=0;j<size;j++)vertices[(v+i)*stride+offset+j]=array[i*size+j];
        offset+=size;
      }
      v+=count;o+=length;
      geometry.dispose();
    }
    const label=field?'Meadow':'Pollinators';
    return {vertices:upload(vertices,GPUBufferUsage.VERTEX,label+' vertex atlas'),
      indices:upload(indices,GPUBufferUsage.INDEX,label+' triangle atlas')};
  }
  const stems=pack(plants,0),wings=pack(creatures,plantCount);
  helpers.children.forEach(c=>c.material.dispose());
  return {stems,wings,args};
}

function survey(land,ecology,texture){
  const n=2049,h=land.h,m=land.cover.image.data;
  const ctx=land.biomes.image.getContext('2d');
  const soil=ctx.getImageData(0,0,n,n).data;
  const data=new Uint8Array(2*h.length);
  for(let j=0,i=0;j<h.length;j++,i+=4){
    data[2*j]=m[i];
    // Reserve one tint bit for the same lane/footpath exclusion as WebGL.
    // Fine grass can feather a verge, but tall blooms never occupy a lane.
    data[2*j+1]=(soil[i]&254)|Number(m[i+3]!==0||m[i+2]>30);
  }
  for(const pond of land.ponds||[])for(const q of pond.cells){
    for(const j of [q,q+1,q+n,q+n+1]){
      if(h[j]/128-64<pond.level+.07)data[2*j]=0;
    }
  }
  const terrain=texture('Meadow grass mask and soil tint',n,'rg8uint',data,2);
  const pixels=new Uint8ClampedArray(513*513*4),sample={};
  for(let j=0,k=0;j<513;j++)for(let i=0;i<513;i++){
    ecology.sample(i*5-1280,j*5-1280,sample);
    pixels[k++]=255*sample.moisture;
    pixels[k++]=255*sample.sun;
    pixels[k++]=255*sample.water;
    pixels[k++]=255*sample.slope;
  }
  const habitat=texture('Meadow moisture, exposure, water and slope',513,'rgba8unorm',pixels,4);
  return {terrain,habitat};
}

// Reuse the terrain tessellator's actual elevation function and its active
// displacement pages. Only the four resources reachable from soilHeight()
// and two samplers are needed, independent of the other ground textures.
function heightLayout(device){
  const fields=[[0,{buffer:{type:'uniform'}}],[1,{texture:{}}],[4,{texture:{}}],
    [5,{texture:{viewDimension:'2d-array'}}],[6,{sampler:{}}],[7,{sampler:{}}]];
  return device.createBindGroupLayout({label:'Ground height and contact relief',
    entries:fields.map(([binding,field])=>({binding,visibility:GPUShaderStage.COMPUTE,...field}))});
}
function heightBinding(device,layout,fields,repeating){
  const {config,survey,ripple,fine}=fields;
  const clamped=device.createSampler({minFilter:'linear',magFilter:'linear'});
  const entries=[[0,{buffer:config}],[1,survey],[4,ripple],[5,fine],[6,clamped],[7,repeating]];
  return device.createBindGroup({layout,entries:entries.map(([binding,resource])=>({binding,resource}))});
}

// The meadow can also render on its own before terrain pages arrive.
function baseHeight(land,texture,upload){
  const source=land.relief?.uniforms;
  const h=land.h;
  let grid=source?.landGrid.value.image.data;
  if(!grid){
    grid=new Uint8Array(4*h.length);
    for(let i=0;i<h.length;i++){
      grid[4*i]=h[i]>>8;grid[4*i+1]=h[i]&255;grid[4*i+3]=255;
    }
  }
  const flow=source?.landFlow.value.image.data||new Uint8Array(512*512).fill(128);
  return {
    config:upload(new Float32Array(4*257),GPUBufferUsage.UNIFORM,'Meadow standalone relief'),
    survey:texture('Survey',2049,'rgba8unorm',grid,4),
    ripple:texture('Micro relief',512,'r8unorm',flow,1),
    fine:texture('Inactive displacement page',1,'rgba8unorm',new Uint8Array(4),4,'2d-array')
  };
}

// Pass just local animal footprints to the GPU. An oriented set of three
// stamps under the body and one at a grazing muzzle is sufficient for a
// visible swath, with continuous flattening and regrowth in the compute pass.
function contacts(woodland){
  const state=new Float32Array(16+4*256),bits=new Uint32Array(state.buffer);
  let first=true;
  function write(eye,groups){
    bits[13]=groups;
    bits[14]=first?0:1;
    state.set(state.subarray(0,2),2);
    state.set(state.subarray(4,8),8);
    state[0]=Math.floor(eye.x/4)*4-32;
    state[1]=Math.floor(eye.z/4)*4-32;
    // Share the exact portrait strength and ground height with WebGL.
    foliageUniforms.animalEye.value.toArray(state,4);
    if(first){state.set(state.subarray(0,2),2);state.set(state.subarray(4,8),8);first=false;}
    let n=0;
    for(const a of woodland.life.animals){
      if(n>124)break;
      if(Math.abs(a.x-eye.x)>36||Math.abs(a.z-eye.z)>36||a.climb>.24)continue;
      const s=a.spec.space*a.scale,dx=Math.sin(a.yaw),dz=Math.cos(a.yaw);
      const rest=a.state==='rest';
      const radius=.135+s*(rest?.35:.286);
      for(const f of [-.31,0,.31]){
        state.set([a.x+dx*s*f,a.z+dz*s*f,radius,rest?1:.85,dx*.27,dz*.27,rest?.84:a.speed>.12?.34:0,0],16+8*n++);
      }
      if(a.state==='graze'||a.state==='drink'||a.state==='forage'){
        const d=a.spec.reach*a.scale*.875;
        state.set([a.x+dx*d,a.z+dz*d,.12+s*.2,.98,dx*.6,dz*.6,.59,0],16+8*n++);
      }
    }
    bits[12]=n;
    return state.subarray(0,16+8*n);
  }
  return {bytes:state.byteLength,write};
}

function stageLayout(device){
  const uniform={type:'uniform'},ro={type:'read-only-storage'},rw={type:'storage'};
  const fields=[{buffer:ro},{buffer:uniform},{texture:{sampleType:'uint'}},{texture:{}},{sampler:{}},
    {buffer:rw},{buffer:ro},{buffer:rw},{buffer:rw},{buffer:rw},{buffer:rw},{texture:{}}];
  return device.createBindGroupLayout({label:'Meadow compute resources',
    entries:fields.map((f,binding)=>({...f,binding,visibility:GPUShaderStage.COMPUTE}))});
}

async function pipelines(device,globals,layout,heights,code){
  const ground=fieldWGSL.replaceAll('@group(1)','@group(2)');
  const compute=device.createShaderModule({label:'Meadow propagation and culling',code:code+ground+germination});
  const raster=device.createShaderModule({label:'Meadow lighting and motion',code:code+meadowRaster});
  const cLayout=device.createPipelineLayout({bindGroupLayouts:[globals,layout,heights]});
  const rLayout=device.createPipelineLayout({bindGroupLayouts:[globals]});
  const attributes=(...formats)=>formats.map(([format,offset],shaderLocation)=>({shaderLocation,format,offset}));
  const base=(field)=>({arrayStride:field?52:40,stepMode:'vertex',attributes:attributes(
    ['float32x3',0],['float32x3',12],['float32x3',24],[field?'float32x4':'float32',36])});
  const instance=(bytes,formats)=>({arrayStride:bytes,stepMode:'instance',
    attributes:attributes(...formats).map(a=>({...a,shaderLocation:a.shaderLocation+4}))});
  const plants=[base(true),instance(rootBytes,[['float32x4',0],['float16x4',16],
    ['float16x4',24],['float16x4',32],['unorm8x4',40],['unorm8x4',44]])];
  const flights=[base(false),instance(visitorBytes,Array.from({length:7},(_,i)=>['float32x4',i*16]))];
  const phase=entryPoint=>device.createComputePipelineAsync({label:entryPoint,layout:cLayout,compute:{module:compute,entryPoint}});
  const additive={operation:'add',srcFactor:'one',dstFactor:'one'};
  const strands=[{format:'rgba16float',blend:{color:additive,alpha:additive}},{format:'rg16float',writeMask:0}];
  const draw=(entryPoint,buffers,fragment,web=false)=>device.createRenderPipelineAsync({
    label:entryPoint,layout:rLayout,vertex:{module:raster,entryPoint,buffers},
    primitive:{topology:web?'line-list':'triangle-list',cullMode:'none'},
    depthStencil:web?{...depthState,depthWriteEnabled:false}:depthState,
    fragment:fragment?{module:raster,entryPoint:fragment,targets:web?strands:colourTargets}:undefined
  });
  const [print,grow,nectar,blades,shade,visitors,orb]=await Promise.all([
    phase('tendMeadow'),phase('growMeadow'),phase('gatherNectar'),
    draw('bladeVertex',plants,'bladeFragment'),draw('bladeShadow',plants),
    draw('visitorVertex',flights,'visitorFragment'),draw('silkVertex',flights,'silkFragment',true)
  ]);
  return {print,grow,nectar,blades,shade,visitors,orb};
}

export async function gpuPrairie({device,globals,code,land,woodland,ecology}){
  const layout=stageLayout(device),heights=heightLayout(device);
  const ready=pipelines(device,globals,layout,heights,code);
  const assets=[];
  const retain=resource=>{assets.push(resource);return resource;};
  const upload=(data,usage,label)=>retain(gpuBuffer(device,data,usage,label));
  const buffer=(label,size,usage=GPUBufferUsage.STORAGE)=>retain(device.createBuffer({label,size,usage}));
  const texture=(label,n,format,data,stride,dimension='2d')=>{
    const img=retain(device.createTexture({label,size:[n,n],format,
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST}));
    device.queue.writeTexture({texture:img},data,{bytesPerRow:n*stride},[n,n]);
    return img.createView({dimension});
  };
  const presets=[0,1,2,3].map(recipes);
  const {rows,ints,sites,visitors}=presets[3];
  const {stems,wings,args}=gardenMesh(upload);
  const {terrain,habitat}=survey(land,ecology,texture);
  const filter=device.createSampler({minFilter:'linear',magFilter:'linear',addressModeU:'repeat',addressModeV:'repeat'});
  const contact=contacts(woodland);
  const colonies=meadowDrifts(land,ecology,woodland);
  const grazing=texture('Pond seepage and grazing',colonies.field.n,'rg8unorm',colonies.field.data,2);
  const B=GPUBufferUsage;
  const atlas=upload(rows,B.STORAGE|B.COPY_DST,'Meadow species, bands and stream offsets');
  const params=buffer('Meadow animal activity',contact.bytes,B.UNIFORM|B.COPY_DST);
  const tracks=[0,1].map(()=>buffer('Meadow trample surface',320*320*16));
  const indirect=upload(args,B.STORAGE|B.INDIRECT|B.COPY_SRC,'Indexed indirect meadow commands');
  const plants=buffer('Culled meadow instances',sites*rootBytes,B.STORAGE|B.VERTEX);
  const stemsNearby=buffer('Blossoms within flight range',64*64*48);
  const flights=buffer('Nectar routes and silk spans',visitors*visitorBytes,B.STORAGE|B.VERTEX);
  const bindings=tracks.map((current,i)=>bind(device,layout,[
    {buffer:atlas},{buffer:params},terrain,habitat,filter,{buffer:current},{buffer:tracks[1-i]},
    {buffer:indirect},{buffer:plants},{buffer:stemsNearby},{buffer:flights},grazing
  ]));
  const slots=Array.from({length:batchCount},(_,i)=>({
    offset:ints[4*i]*(i<plantCount?rootBytes:visitorBytes),command:20*i
  }));
  let pipes;
  function dispose(){for(const asset of assets)asset.destroy();}
  try{pipes=await ready;}catch(err){dispose();throw err;}
  let ping=0,enabled=false,visiting=false,profile=presets[3];
  const bytes={r8unorm:1,rg8uint:2,rg8unorm:2,rgba8unorm:4};
  let sourceCount=0,tileX,tileZ;
  // Stream centres only when the camera moves to a different tile. Each
  // recipe has its own stable identity independent of its new buffer slot.
  function seedBanks(eye,changed){
    const x=Math.floor(eye.x/8),z=Math.floor(eye.z/8);
    if(!changed&&x===tileX&&z===tileZ)return;
    tileX=x;tileZ=z;
    const {rows,sourceOffset,ring}=profile;
    let cursor=sourceOffset;
    for(let j=z-ring;j<=z+ring;j++)for(let i=x-ring;i<=x+ring;i++){
      for(const parcel of colonies.at(i,j)){
        rows.set(parcel,cursor);
        cursor+=8;
      }
    }
    sourceCount=(cursor-sourceOffset)/8;
    const start=changed?0:sourceOffset;
    if(cursor>start)device.queue.writeBuffer(atlas,4*start,rows,start,cursor-start);
  }
  let currentField,standalone,groundGroup;
  const stats={grassTypes:grasses.length,flowerTypes:flowers.length,meadowSites:0,meadowDraws:0,meadowMB:0};
  function update(frame){
    const eye=frame.camera.position;
    const shared=land.gpuTerrainFields;
    const field=shared?.device===device?shared:(standalone??=baseHeight(land,texture,upload));
    if(field!==currentField){
      currentField=field;
      groundGroup=heightBinding(device,heights,field,filter);
      stats.meadowMB=Math.round(assets.reduce((total,a)=>total+(a.size??a.width*a.height*bytes[a.format]),0)/1048576);
    }
    const target=presets[frame.quality]||presets[3];
    const changed=profile!==target;
    profile=target;
    enabled=eye.y<404&&Math.abs(eye.x)<1502&&Math.abs(eye.z)<1502;
    visiting=enabled&&frame.hour>6.1&&frame.hour<17.95;
    if(enabled)seedBanks(eye,changed);
    else tileX=undefined;
    if(changed&&!enabled)device.queue.writeBuffer(atlas,0,profile.rows,0,profile.sourceOffset);
    stats.meadowSites=enabled?(profile.groups+sourceCount)*64:0;
    stats.meadowDrifts=enabled?sourceCount:0;
    stats.meadowDraws=enabled?(visiting?batchCount:plantCount):0;
    device.queue.writeBuffer(params,0,contact.write(eye,profile.groups));
  }
  function compute(pass){
    ping^=1;
    pass.setPipeline(pipes.print);
    pass.setBindGroup(1,bindings[ping]);
    pass.setBindGroup(2,groundGroup);
    pass.dispatchWorkgroups(40,40);
    if(!enabled)return;
    pass.setPipeline(pipes.grow);
    pass.dispatchWorkgroups(profile.groups+sourceCount);
    if(visiting){
      pass.setPipeline(pipes.nectar);
      pass.dispatchWorkgroups(1,1,4);
    }
  }
  function blades(pass,shade){
    pass.setPipeline(shade?pipes.shade:pipes.blades);
    pass.setVertexBuffer(0,stems.vertices);
    pass.setIndexBuffer(stems.indices,'uint32');
    for(let i=0;i<plantCount;i++){
      if(shade&&i!==1&&i<6)continue;
      pass.setVertexBuffer(1,plants,slots[i].offset);
      pass.drawIndexedIndirect(indirect,slots[i].command);
    }
  }
  function shadow(pass){if(enabled)blades(pass,true);}
  function draw(pass){
    if(!enabled)return;
    blades(pass,false);
    if(!visiting)return;
    pass.setPipeline(pipes.visitors);
    pass.setVertexBuffer(0,wings.vertices);
    pass.setIndexBuffer(wings.indices,'uint32');
    for(let i=plantCount;i<batchCount;i++){
      if(i===batchCount-1)pass.setPipeline(pipes.orb);
      pass.setVertexBuffer(1,flights,slots[i].offset);
      pass.drawIndexedIndirect(indirect,slots[i].command);
    }
  }
  return {update,compute,draw,shadow,stats,dispose};
}
