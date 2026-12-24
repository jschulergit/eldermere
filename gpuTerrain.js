import {bind,gpuBuffer,colourTargets,depthState} from './gpuShared.js';
import {gpuTextureArray} from './textures.js';
import {gridIndices,candidates,terrainHierarchy,fieldWGSL,selectionWGSL,terrainVertex} from './gpuTerrainMesh.js';
import {soilWGSL,bakeWGSL,lightingWGSL} from './gpuTerrainSoil.js';
import {createTerrainCache} from './gpuTerrainPages.js';

// The native renderer shares the authoritative field and physical relief
// cache with navigation, hoof placement, tree roots and the other backend.
// Repack unused channels to keep all survey data in three RGBA8 textures.
function fields(device,land,maps,layout,own,images){
  const scans=land.relief,{landGrid,landGradient,landDetail,landFlow}=scans.uniforms;
  const slope=landGradient.value.image.data;
  const cover=land.cover.image.data;
  const b=land.biomePixels;
  const normal=new Uint8Array(slope.length),biome=new Uint8Array(slope.length);
  for(let k=0;k<slope.length;k+=4){
    normal[k]=slope[k];normal[k+1]=slope[k+2];
    normal[k+2]=b[k];normal[k+3]=b[k+1];
    biome[k]=b[k+2];biome[k+1]=cover[k+1];biome[k+2]=cover[k+2];biome[k+3]=cover[k+3];
  }
  const raw=(label,size,data,format='rgba8unorm')=>{
    const texture=own(device.createTexture({label,size,format,
      usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING}));
    if(data)device.queue.writeTexture({texture},data,{bytesPerRow:size[0]*(format==='r8unorm'?1:4)},size);
    return texture;
  };
  const survey=raw('Terrain heights and wet shore mask',[2049,2049],landGrid.value.image.data);
  const normals=raw('Ground slopes and stone coverage',[2049,2049],normal);
  const coverMap=raw('Roads, ambient shade and ground vegetation',[2049,2049],biome);
  const ripple=raw('Eroded ground relief',[512,512],landFlow.value.image.data,'r8unorm');
  const {width,height,depth,data}=landDetail.value.image;
  const fine=raw('Contact relief tiles',[width,height,depth]);
  const image=list=>{
    const texture=own(gpuTextureArray(device,list));
    images.shareLayers(texture,list);
    return texture.createView();
  };
  const colours=image(maps.filter((_,i)=>!(i&1)));
  const normalsAtlas=image(maps.filter((_,i)=>i&1));
  const packed=image([maps.surface]);
  const linear={magFilter:'linear',minFilter:'linear',mipmapFilter:'linear'};
  const clamp=device.createSampler(linear);
  const repeat=device.createSampler({...linear,addressModeU:'repeat',addressModeV:'repeat',maxAnisotropy:4});
  const uniforms=new Float32Array(4*257),table=new Int32Array(uniforms.buffer,16);
  const config=own(device.createBuffer({label:'Terrain clipmap parameters',size:uniforms.byteLength,
    usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}));
  const group=bind(device,layout,[{buffer:config},survey.createView(),normals.createView(),coverMap.createView(),
    ripple.createView(),fine.createView(),clamp,repeat,colours,normalsAtlas,packed]);
  const prior=new Array(depth);
  function update(reach){
    const eye=scans.lodEye;
    uniforms[0]=eye.x;uniforms[1]=eye.y;uniforms[2]=eye.z;uniforms[3]=reach;
    table.fill(0);
    // The cache also keeps old pages, which may alias a current table cell.
    for(const key of scans.activeKeys){
      const page=scans.pages.get(key);
      // Match the signed 10 m page key in relief.js, including negative X.
      const z=Math.floor((key+512)/1024),x=key-1024*z,idx=((z&15)*16+(x&15))*4;
      const layer=page.layer;
      table[idx]=x;table[idx+1]=z;table[idx+2]=layer+1;
      if(prior[layer]===key)continue;
      prior[layer]=key;
      const offset=layer*width*height*4;
      device.queue.writeTexture({texture:fine,origin:[0,0,layer]},
        data,{offset,bytesPerRow:width*4},[width,height,1]);
    }
    device.queue.writeBuffer(config,0,uniforms);
  }
  const heights={config,survey:survey.createView(),fine:fine.createView(),ripple:ripple.createView()};
  return {group,update,heights};
}

export async function gpuTerrain({device,globals,code,land,maps,images}){
  const d=device,resources=[];
  function own(resource){resources.push(resource);return resource;}
  const stats={};
  const C=GPUShaderStage.COMPUTE,F=GPUShaderStage.FRAGMENT,V=GPUShaderStage.VERTEX;
  const layout=(label,entries)=>d.createBindGroupLayout({label,entries:entries.map((entry,binding)=>({...entry,binding}))});
  const storage=(visibility,type='read-only-storage')=>({visibility,buffer:{type}});
  const texture=(visibility,viewDimension='2d')=>({visibility,texture:{viewDimension}});
  const sampler={visibility:C|V|F,sampler:{}};
  const out={visibility:C,storageTexture:{format:'rgba8unorm',access:'write-only'}};
  const common=layout('Terrain fields',[
    storage(C|V|F,'uniform'),texture(C|V|F),texture(C|V|F),texture(C|F),texture(C|V),
    texture(C|V,'2d-array'),sampler,sampler,texture(C|F,'2d-array'),texture(C|F,'2d-array'),texture(C|F)
  ]);
  const selection=layout('Terrain compaction',[storage(C),...Array.from({length:7},()=>storage(C,'storage'))]);
  const bakeLayout=layout('Terrain page jobs',[storage(C),out,out]);
  const drawLayout=layout('Terrain visible leaves',[storage(V),storage(F),texture(F),texture(F)]);

  const pipelineLayout=last=>d.createPipelineLayout({bindGroupLayouts:[globals,common,last]});
  const module=(label,source)=>d.createShaderModule({label,code:code+fieldWGSL+source});
  const computePipeline=(entryPoint,last,source)=>d.createComputePipelineAsync({
    label:entryPoint,layout:pipelineLayout(last),compute:{module:module(entryPoint,source),entryPoint}
  });
  const surface=module('Displaced terrain and soil',terrainVertex+soilWGSL+lightingWGSL);
  const renderPipeline=(shadow,mirror=false)=>d.createRenderPipelineAsync({
    label:shadow?'Terrain sun casters':mirror?'Reflected banks':'Virtual terrain',layout:pipelineLayout(drawLayout),
    vertex:{module:surface,entryPoint:shadow?'terrainShadow':'terrainVS'},
    fragment:shadow?undefined:{module:surface,entryPoint:'groundFS',targets:colourTargets},
    // A distorted reflection ray can cross the water plane inside a bank.
    // The first surface above the clip plane is then the back of the hill.
    // Let it write depth before drawing distant windows and lantern halos.
    primitive:{topology:'triangle-list',cullMode:mirror?'none':'back',frontFace:'ccw'},
    // Negative depth bias pushes a reverse-Z caster away from the light.
    // The slope term matters most on oblique banks at sunset.
    depthStencil:shadow?{...depthState,depthBias:-2,depthBiasSlopeScale:-1.5}:depthState
  });
  const pipelines=Promise.all([
    computePipeline('selectLand',selection,selectionWGSL),
    computePipeline('bakeLand',bakeLayout,soilWGSL+bakeWGSL),
    renderPipeline(false),renderPipeline(true),renderPipeline(false,true)
  ]);
  const index=gridIndices(),U=GPUBufferUsage;
  const indices=own(gpuBuffer(d,index,U.INDEX,'Reusable patch lattice'));
  const ranges=own(gpuBuffer(d,terrainHierarchy(land),U.STORAGE,'Survey node bounds'));
  const stream=label=>own(d.createBuffer({label,size:candidates*16,usage:U.STORAGE}));
  const main=stream('Visible terrain patch stream'),shadow=[0,1,2].map(i=>stream('Sunlit terrain patch stream '+i));
  const mirror=stream('Reflected terrain patch stream');
  const pond=stream('Pond terrain patch stream');
  const start=new Uint32Array(30).map((v,i)=>i%5?0:index.length);
  const indirect=own(d.createBuffer({label:'Terrain indexed draws',size:start.byteLength,
    usage:U.INDIRECT|U.STORAGE|U.COPY_DST|U.COPY_SRC}));
  const selected=bind(d,selection,[ranges,main,shadow[0],indirect,shadow[1],shadow[2],mirror,pond].map(buffer=>({buffer})));
  const source=fields(d,land,maps,common,own,images);
  land.gpuTerrainFields={device,layout:common,group:source.group,...source.heights};
  const cache=createTerrainCache(d,land,stats,{bakeLayout,drawLayout,main,alternate:[...shadow,mirror,pond]});
  const [choose,bake,drawSurface,drawShadow,drawMirror]=await pipelines;

  function render(pass,pipeline,streamIndex=0){
    pass.setPipeline(pipeline);
    pass.setBindGroup(1,source.group);
    pass.setBindGroup(2,cache.bindings(streamIndex));
    pass.setIndexBuffer(indices,'uint16');
    pass.drawIndexedIndirect(indirect,streamIndex*20);
  }
  return {
    stats,
    update(frame){
      source.update(cache.update(frame));
      d.queue.writeBuffer(indirect,0,start);
    },
    compute(pass){
      pass.setBindGroup(1,source.group);
      pass.setPipeline(choose);
      pass.setBindGroup(2,selected);
      pass.dispatchWorkgroups(candidates/64);
      cache.bake(pass,bake);
    },
    draw(pass){render(pass,drawSurface);},
    reflect(pass,layer=0){render(pass,drawMirror,4+layer);},
    shadow(pass,layer){render(pass,drawShadow,1+layer);},
    destroy(){
      if(land.gpuTerrainFields?.group===source.group)delete land.gpuTerrainFields;
      cache.destroy();for(const item of resources)item.destroy();
    }
  };
}
