// KTX2 assets are authored next to the unmodified source set. Basis Universal
// runs in local workers. The same texture object feeds WebGL or native WebGPU.
import * as T from 'three';

const resource=path=>globalThis.elderAsset?globalThis.elderAsset(path):path;
const sourceOnly=new Set(['cover.png','biomes.png','lanes.png','chart.jpg']);
const requests=new Map(),records=new Map(),preloads=[];
let support,configured=false,workers;
const urlMode=typeof location==='undefined'?'':new URLSearchParams(location.search).get('textures');

// Values are Basis transcoder target, Three constant, WebGPU format and bytes
// per 4x4 block. ETC1 blocks are the opaque subset of ETC2 RGB.
const formats={
  BC1:[2,T.RGBA_S3TC_DXT1_Format,'bc1-rgba-unorm',8],
  BC3:[3,T.RGBA_S3TC_DXT5_Format,'bc3-rgba-unorm',16],
  BC4:[4,T.RED_RGTC1_Format,'bc4-r-unorm',8],
  BC7:[7,T.RGBA_BPTC_Format,'bc7-rgba-unorm',16],
  ASTC:[10,T.RGBA_ASTC_4x4_Format,'astc-4x4-unorm',16],
  ETC2:[0,T.RGB_ETC2_Format,'etc2-rgb8unorm',8],
  'ETC2+A':[1,T.RGBA_ETC2_EAC_Format,'etc2-rgba8unorm',16]
};
function detect(context){
  if(!context||urlMode==='source')return {};
  const gl=name=>!!context.getExtension?.(name);
  const enabled=name=>!!context.features?.has('texture-compression-'+name);
  const bc=enabled('bc');
  const result={
    bc1:bc||gl('WEBGL_compressed_texture_s3tc'),
    srgb:bc||gl('WEBGL_compressed_texture_s3tc_srgb'),
    bc4:bc||gl('EXT_texture_compression_rgtc'),
    bc7:bc||gl('EXT_texture_compression_bptc'),
    etc:enabled('etc2')||gl('WEBGL_compressed_texture_etc'),
    astc:enabled('astc')||gl('WEBGL_compressed_texture_astc'),
    webgl:!!context.getExtension
  };
  return urlMode==='etc2'&&result.etc?{etc:true}:result;
}
function choose(name,srgb){
  if(!support)return;
  if(name==='pelage.jpg'&&support.bc4)return 'BC4';
  const leaf=/^arbor\/(sprigs|canopy|far)\.webp$/.test(name);
  const detail=leaf||/normal|nor_gl|-n\.webp|surface\.|pelage/.test(name);
  // WebGL S3TC restricts non-block-aligned mips. Prefer BPTC or ETC2
  // for non-power-of-two charts and for layered terrain.
  const s3tc=support.bc1&&(!srgb||support.srgb)&&
    (!support.webgl||!/(cherry-|sprigs|slate|paving|tile|rose|lancet|_diff|_nor_gl|bark_debris)/.test(name));
  if(support.astc&&detail)return 'ASTC';
  if(support.bc7&&(detail||!s3tc))return 'BC7';
  if(support.etc)return leaf?'ETC2+A':'ETC2';
  if(s3tc)return leaf?'BC3':'BC1';
  if(support.astc)return 'ASTC';
}
export function configureTextures(context){
  support=detect(context);
  configured=true;
  for(const request of preloads)request.start();
}
export function texturesReady(){
  return Promise.all(preloads.map(item=>item.promise));
}

async function read(path,asText=false){
  const response=await fetch(resource(path));
  if(!response.ok)throw Error(path+' '+response.status);
  return asText?response.text():response.arrayBuffer();
}

// Executed inside a worker with the unmodified vendored Basis WASM wrapper.
function basisWorker(){
  let ready;
  self.onmessage=async({data})=>{
    const {id,buffer,format}=data;
    try{
      if(!ready)ready=BASIS({wasmBinary:data.wasm}).then(module=>{
        module.initializeBasis();
        return module;
      });
      const B=await ready;
      const file=new B.KTX2File(new Uint8Array(buffer));
      try{
        if(!file.isValid()||file.getFaces()!==1||file.getLayers()>1||!file.startTranscoding())
          throw Error('Unsupported KTX2');
        const width=file.getWidth(),height=file.getHeight();
        const n=file.getLevels(),mips=[];
        if(!width||!height||n!==1+Math.floor(Math.log2(Math.max(width,height))))
          throw Error('KTX2 needs a complete mip chain');
        for(let i=0;i<n;i++){
          const bytes=new Uint8Array(file.getImageTranscodedSizeInBytes(i,0,0,format));
          if(!file.transcodeImage(bytes,i,0,0,format,0,-1,-1))throw Error('Invalid KTX2 mip '+i);
          mips.push({width:Math.max(1,width>>i),height:Math.max(1,height>>i),data:bytes});
        }
        self.postMessage({id,mips},mips.map(level=>level.data.buffer));
      }finally{file.close();file.delete();}
    }catch(error){self.postMessage({id,error:String(error)});}
  };
}

async function createWorkers(){
  const base='assets-ktx/basis/';
  const [wrapper,wasm]=await Promise.all([read(base+'transcoder.txt',true),read(base+'transcoder.wasm')]);
  const src=new Blob([wrapper,'\n(',basisWorker.toString(),')();'],{type:'text/javascript'});
  const url=URL.createObjectURL(src),slots=[];
  let next=0,idle;
  function close(){
    for(const slot of slots)slot.worker.terminate();
    URL.revokeObjectURL(url);
    workers=null;
  }
  try{
    const count=Math.min(3,Math.max(1,Math.floor((navigator.hardwareConcurrency||4)/2)));
    for(let i=0;i<count;i++){
      const worker=new Worker(url),tasks=new Map();
      const slot={worker,tasks,bytes:0,first:true};
      worker.onmessage=({data:{id,error,mips}})=>{
        const task=tasks.get(id);
        if(!task)return;
        tasks.delete(id);slot.bytes-=task.length;
        if(error)task.reject(Error(error));else task.resolve(mips);
        // Release each worker's high-water WASM heap once loading settles.
        if(!slots.some(s=>s.tasks.size))idle=setTimeout(close,3000);
      };
      worker.onerror=e=>{
        for(const s of slots)for(const task of s.tasks.values())task.reject(Error(e.message));
        close();
      };
      slots.push(slot);
    }
  }catch(error){close();throw error;}
  return (buffer,format)=>new Promise((resolve,reject)=>{
    clearTimeout(idle);
    const slot=slots.reduce((a,b)=>a.bytes<=b.bytes?a:b),id=next++,length=buffer.byteLength;
    slot.bytes+=length;
    slot.tasks.set(id,{length,resolve,reject});
    slot.worker.postMessage({id,buffer,format,wasm:slot.first?wasm:null},[buffer]);
    slot.first=false;
  });
}

function configure(t,name,{srgb=false,tiled=true,flipY=false,anisotropy=4}){
  t.name=name;
  if(!t.isCompressedTexture)t.flipY=flipY;
  if(tiled)t.wrapS=t.wrapT=T.RepeatWrapping;
  t.anisotropy=anisotropy;
  if(srgb)t.colorSpace=T.SRGBColorSpace;
  return t;
}
async function source(name,opts){
  const tex=await new T.TextureLoader().loadAsync(resource('assets/'+name));
  return configure(tex,name,opts);
}
function sourceSize(w,h){
  let bytes=0;
  for(;;){
    bytes+=4*w*h;
    if(w===1&&h===1)return bytes;
    w=Math.max(1,w>>1);h=Math.max(1,h>>1);
  }
}
async function decode(name,opts,codec){
  const blob=await read('assets-ktx/'+name+'.ktx2');
  const [format,three,gpu,blockBytes]=formats[codec];
  const transcode=await (workers??=createWorkers());
  const mips=await transcode(blob,format);
  for(const m of mips){
    if(m.data.byteLength!==Math.ceil(m.width/4)*Math.ceil(m.height/4)*blockBytes)
      throw Error('Unexpected KTX2 block count');
  }
  const {width,height}=mips[0];
  const t=new T.CompressedTexture(mips,width,height,three,T.UnsignedByteType);
  t.userData.gpuFormat=gpu+(opts.srgb?'-srgb':'');
  t.userData.blockBytes=blockBytes;
  if(name==='earth/surface.webp'){
    t.userData.heightImage=await new T.ImageLoader().loadAsync(resource('assets-ktx/earth/height.png'));
  }
  t.needsUpdate=true;
  return configure(t,name,opts);
}
async function request(name,opts){
  const codec=!opts.source&&choose(name,opts.srgb);
  let result;
  if(codec){
    try{result=await decode(name,opts,codec);}
    catch(error){console.warn('KTX2 fallback for '+name,error.message);}
  }
  if(!result)result=await source(name,opts);
  const raw=sourceSize(result.image.width,result.image.height);
  records.set(name,{name,format:result.isCompressedTexture?codec:'source',sourceBytes:raw,
    bytes:result.isCompressedTexture?result.mipmaps.reduce((n,m)=>n+m.data.byteLength,0):raw});
  return result;
}

export function loadTexture(name,options={}){
  // Only coalesce simultaneous requests. The terrain generator disposes
  // its input images, and reusing them would pin decoded pixels in RAM.
  if(sourceOnly.has(name))return source(name,options);
  const key=name+JSON.stringify(options);
  if(!requests.has(key))requests.set(key,request(name,options).finally(()=>requests.delete(key)));
  return requests.get(key);
}
export async function loadLayerSet(names){
  const layers=await Promise.all(names.map(name=>loadTexture(name)));
  if(layers.some(t=>t.format!==layers[0].format))
    return Promise.all(names.map(name=>loadTexture(name,{source:true})));
  return layers;
}

// Construction code keeps stable texture references while scene meshes are
// assembled. All material maps finish before the first shader compilation.
export function pendingTexture(name,options,pending){
  const target=new T.Texture();
  const start=()=>loadTexture(name,options).then(t=>{
    target.copy(t);
    if(t.isCompressedTexture)target.isCompressedTexture=true;
    return target;
  });
  if(pending)pending.push(start());
  else{
    const item={start(){item.promise??=start();}};
    preloads.push(item);
    if(configured)item.start();
  }
  return target;
}
export function textureStats(){
  const entries=[...records.values()],formats=new Set(entries.map(t=>t.format));
  const sum=key=>entries.reduce((total,t)=>total+t[key],0);
  const fallbacks=entries.filter(t=>t.format==='source').length;
  return {format:[...formats].sort().join(' · '),count:entries.length-fallbacks,bytes:sum('bytes'),
    sourceBytes:sum('sourceBytes'),fallbacks,entries};
}

// WebGL uses a single 2D array binding for all five terrain albedos.
export function compressedLayers(textures){
  const base=textures[0];
  if(!base.isCompressedTexture)return null;
  const mips=base.mipmaps.map(({width,height,data},i)=>{
    const bytes=new Uint8Array(data.byteLength*textures.length);
    textures.forEach((t,j)=>bytes.set(t.mipmaps[i].data,j*data.byteLength));
    return {width,height,data:bytes};
  });
  const t=new T.CompressedArrayTexture(mips,base.image.width,base.image.height,textures.length,base.format);
  t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;t.needsUpdate=true;
  return t;
}

// A GPUTexture can be bound as a 2d view with one layer or a 2d-array view
// with several. Compressed mip extents are physical (padded to whole blocks).
export function gpuTextureArray(device,textures){
  const base=textures[0],{width,height}=base.image,compressed=base.isCompressedTexture;
  const format=compressed?base.userData.gpuFormat:'rgba8unorm'+(base.colorSpace===T.SRGBColorSpace?'-srgb':'');
  const levels=compressed?base.mipmaps.length:1+Math.floor(Math.log2(Math.max(width,height)));
  const usage=GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|
    (compressed?0:GPUTextureUsage.RENDER_ATTACHMENT);
  const tex=device.createTexture({label:base.name,format,usage,size:[width,height,textures.length],mipLevelCount:levels});
  const canvas=compressed?null:document.createElement('canvas'),ctx=canvas?.getContext('2d');
  for(const [z,layer] of textures.entries()){
    if(compressed!==layer.isCompressedTexture||layer.image.width!==width||layer.image.height!==height||
      (compressed&&layer.userData.gpuFormat!==format))throw Error('Incompatible layers for '+base.name);
    for(let i=0;i<levels;i++){
      const dest={texture:tex,mipLevel:i,origin:[0,0,z]};
      if(compressed){
        const m=layer.mipmaps[i],x=Math.ceil(m.width/4),y=Math.ceil(m.height/4);
        device.queue.writeTexture(dest,m.data,{bytesPerRow:x*layer.userData.blockBytes},[4*x,4*y,1]);
      }else{
        const w=Math.max(1,width>>i),h=Math.max(1,height>>i);
        let img=layer.image;
        if(i){
          canvas.width=w;canvas.height=h;
          ctx.drawImage(img,0,0,w,h);img=canvas;
        }
        device.queue.copyExternalImageToTexture({source:img,flipY:layer.flipY},dest,[w,h,1]);
      }
    }
  }
  if(canvas)canvas.width=canvas.height=1;
  return tex;
}
