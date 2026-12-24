import * as T from 'three';

// Compressed blocks go straight to their native mip level. Only this
// backend retires upload-only data. Device recovery and renderer changes
// reload the document, so the WebGL path always gets intact textures.
export function texturePool(device){
  const cache=new WeakMap(),pipelines=new Map();
  const sampler=device.createSampler({addressModeU:'repeat',addressModeV:'repeat',magFilter:'linear',minFilter:'linear',mipmapFilter:'linear',maxAnisotropy:4});
  const bilinear=device.createSampler({magFilter:'linear',minFilter:'linear'});
  const mip=device.createShaderModule({code:`
    @group(0) @binding(0) var image:texture_2d<f32>;
    @group(0) @binding(1) var s:sampler;
    @vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{
      return vec4f(f32((i<<1u)&2u)*2.-1.,1.-f32(i&2u)*2.,0.,1.);
    }
    @fragment fn fs(@builtin(position) p:vec4f)->@location(0) vec4f{
      return textureSampleLevel(image,s,p.xy/vec2f(max(textureDimensions(image)/2u,vec2u(1))),0.);
    }
  `});
  function generate(image,n,format){
    let p=pipelines.get(format);
    if(!p){
      p=device.createRenderPipeline({label:'Material mip filter',layout:'auto',vertex:{module:mip},fragment:{module:mip,targets:[{format}]}});
      pipelines.set(format,p);
    }
    const encoder=device.createCommandEncoder();
    let last=image.createView({baseMipLevel:0,mipLevelCount:1});
    for(let level=1;level<n;level++){
      const out=image.createView({baseMipLevel:level,mipLevelCount:1});
      const pass=encoder.beginRenderPass({colorAttachments:[{view:out,loadOp:'clear',storeOp:'store'}]});
      pass.setPipeline(p);pass.setBindGroup(0,device.createBindGroup({layout:p.getBindGroupLayout(0),entries:[
        {binding:0,resource:last},{binding:1,resource:bilinear}]}));
      pass.draw(3);pass.end();last=out;
    }
    device.queue.submit([encoder.finish()]);
  }
  let bytes=0,blocks=0,retired=0,sharedLayers=0;
  const stats=()=>({materialMB:bytes/1048576,compressedMB:blocks/1048576,
    retiredMipMB:retired/1048576,sharedLayers});
  function retire(t){
    // writeTexture copies the supplied bytes during the call. Keep the
    // descriptors and view for materials that arrive later in flight.
    for(const {data} of t.mipmaps)retired+=data.byteLength;
    t.mipmaps=[];
  }
  function shareLayers(image,list){
    // Source-mode material mips use the GPU filter, which differs from
    // the canvas filter for uncompressed arrays. Only share identical
    // compressed mip chains. The terrain owns this texture's lifetime.
    for(const [i,t] of list.entries()){
      if(!t.isCompressedTexture||cache.has(t)||image.format!==t.userData.gpuFormat||
         image.mipLevelCount!==t.mipmaps.length||image.width!==t.image.width||image.height!==t.image.height)continue;
      const view=image.createView({dimension:'2d',baseArrayLayer:i,arrayLayerCount:1});
      cache.set(t,{view});
      retire(t);
      sharedLayers++;
    }
  }
  function upload(t){
    const source=t.image,{width:w,height:h}=source;
    const compressed=t.isCompressedTexture&&t.userData.gpuFormat;
    if(t.isCompressedTexture&&!compressed)throw Error('Missing native format for '+t.name);
    if(compressed&&!t.mipmaps.length)throw Error('Retired native texture requires a reload: '+t.name);
    const red=t.format===T.RedFormat;
    const format=compressed||(red?'r8unorm':t.colorSpace===T.SRGBColorSpace?'rgba8unorm-srgb':'rgba8unorm');
    const n=compressed?t.mipmaps.length:t.generateMipmaps?1+Math.floor(Math.log2(Math.max(w,h))):1;
    const image=device.createTexture({label:t.name||source.src?.split('/').pop().slice(-60)||format,size:[w,h],format,
      mipLevelCount:n,usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING|(compressed?0:GPUTextureUsage.RENDER_ATTACHMENT)});
    let cost=0;
    if(compressed){
      t.mipmaps.forEach(({width,height,data},mipLevel)=>{
        const x=Math.ceil(width/4),y=Math.ceil(height/4);
        device.queue.writeTexture({texture:image,mipLevel},data,{bytesPerRow:data.byteLength/y},[x*4,y*4]);
        cost+=data.byteLength;
      });
      blocks+=cost;
    }else{
      if(source.data){
        device.queue.writeTexture({texture:image},source.data,{bytesPerRow:w*(red?1:4)},[w,h]);
      }else device.queue.copyExternalImageToTexture({source,flipY:t.flipY},{texture:image},[w,h]);
      if(n>1)generate(image,n,format);
      cost=Math.round(w*h*(red?1:4)*(n===1?1:4/3));
    }
    bytes+=cost;
    const entry={view:image.createView(),image,cost,compressed};
    cache.set(t,entry);
    if(compressed)retire(t);
    const free=()=>{t.removeEventListener('dispose',free);cache.delete(t);image.destroy();bytes-=cost;if(compressed)blocks-=cost;};
    t.addEventListener('dispose',free);
    return entry;
  }
  function view(t,defaultView=white){
    if(!t?.image?.width||t.isRenderTargetTexture)return defaultView;
    return (cache.get(t)||upload(t)).view;
  }
  const solid=a=>upload(new T.DataTexture(new Uint8Array([...a,255]),1,1)).view;
  const white=solid([255,255,255]),flat=solid([128,128,255]);
  return {sampler,view,white,flat,stats,shareLayers};
}
