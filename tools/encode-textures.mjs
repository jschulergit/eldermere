// Offline exporter. Run npm ci --ignore-scripts in tools/ first, or set
// BASISU to a compatible command-line encoder. The browser does not run npm.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';

const require=createRequire(import.meta.url),sharp=require('sharp');
const root=fileURLToPath(new URL('../',import.meta.url));
const images=path.join(root,'assets'),target=path.join(root,'assets-ktx');
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'eldermere-ktx-'));
const execute=promisify(execFile);
const cmd=process.env.BASISU||defaultEncoder();
function defaultEncoder(){
  const pkg=require.resolve('@gpu-tex-enc/basis/package.json');
  const rel=require(pkg).bin['basisu-'+process.platform+'-'+process.arch];
  if(!rel)throw Error('Specify a local Basis Universal executable in BASISU.');
  return path.resolve(path.dirname(pkg),rel);
}
const opts=process.argv.slice(2);
const needed=key=>!opts.length||opts.some(prefix=>key.startsWith(prefix));
const dataFiles=new Set(['biomes.png','cover.png','lanes.png','chart.jpg']);
async function encode(key){
  const output=path.join(target,key+'.ktx2'),source=path.join(images,key);
  const t0=performance.now(),img=sharp(source);
  const {width,height,hasAlpha}=await img.metadata();
  // Compressed blocks cannot be turned upside-down on upload. Match the
  // original per-material UV conventions explicitly at build time.
  const bark=/^arbor\/(pine|oak|cherry)-/.test(key);
  const flipY=bark||/^(masonry|priory)\//.test(key)||key==='pelage.jpg';
  const albedo=!/(-arm|-nor(?:mal)?|-surface|-n)\./.test(key)&&
    (bark||/^(priory|masonry)\//.test(key)||key.endsWith('_diff.webp')||hasAlpha);
  const normal=/(normal|nor_gl|-n\.)/.test(key);
  const clamp=/^understory\//.test(key)||key==='moon.jpg'||(/^arbor\//.test(key)&&!bark&&key!=='arbor/branch-detail.webp');
  const uastc=normal||hasAlpha||key==='earth/surface.webp'||key==='pelage.jpg'||/-surface\.jpg/.test(key);
  if(width%4||height%4)throw Error(key+' has an unaligned size.');
  if(flipY)img.flip();
  const args=['-ktx2','-mipmap','-mip_filter','kaiser','-max_threads','12'];
  if(!albedo)args.push('-linear');
  if(clamp)args.push('-mip_clamp');
  if(normal)args.push('-normal_map','-mip_renorm');
  if(uastc)args.push('-uastc','-uastc_level','2','-ktx2_zstandard_level','9');
  else args.push('-q','225','-comp_level','1');
  const staged=path.join(tmp,'input.png'),result=path.join(tmp,'output.ktx2');
  await img.png({compressionLevel:1}).toFile(staged);
  await execute(cmd,['-file',staged,'-output_file',result,...args],{windowsHide:true});
  const bytes=await fs.readFile(result);
  const levels=bytes.readUInt32LE(40);
  if(bytes.readUInt32LE(20)!==width||bytes.readUInt32LE(24)!==height||levels!==1+Math.floor(Math.log2(Math.max(width,height))))
    throw Error(key+' incomplete KTX2 mip chain');
  await fs.mkdir(path.dirname(output),{recursive:true});
  await fs.writeFile(output,bytes);
  if(key==='earth/surface.webp'){
    // A small CPU copy of the blue elevation channel lets the relief
    // generator sample the terrain without decoding the full 4K atlas.
    await sharp(source).resize(1024,1024,{kernel:'mitchell'}).extractChannel('blue')
      .png().toFile(path.join(target,'earth','height.png'));
  }
  console.log(key, width+'x'+height, levels+' mips',uastc?'UASTC':'ETC1S',albedo?'sRGB':'linear',
    flipY?'flipped':'',bytes.length+' bytes',Math.round(performance.now()-t0)+' ms');
}
try{
  const keys=(await fs.readdir(images,{recursive:true})).map(k=>k.split(path.sep).join('/'))
    .filter(k=>/\.(?:png|jpg|webp)$/.test(k)&&!dataFiles.has(k)&&needed(k)).sort();
  if(!keys.length)throw Error('No matching input textures');
  for(const key of keys)await encode(key);
}finally{
  for(const file of ['input.png','output.ktx2'])await fs.rm(path.join(tmp,file),{force:true});
  await fs.rmdir(tmp);
}
