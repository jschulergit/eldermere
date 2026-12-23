// Optional headless check. Only Node and the vendored Basis transcoder are used.
// Exercise real mip decoding for several targets even on a build host without a GPU.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const src=path.join(root,'assets'),dest=path.join(root,'assets-ktx');
const basis=createRequire(import.meta.url)('../assets-ktx/basis/transcoder.txt');
const wasmBinary=new Uint8Array(await fs.readFile(path.join(dest,'basis/transcoder.wasm')));
const transcoder=await basis({wasmBinary});
transcoder.initializeBasis();

const all=async dir=>(await fs.readdir(dir,{recursive:true})).map(k=>k.split(path.sep).join('/')).sort();
const originals=(await all(src)).filter(k=>/\.(jpg|webp|png)$/.test(k)&&
  !['biomes.png','cover.png','lanes.png','chart.jpg'].includes(k));
assert.deepEqual((await all(dest)).filter(k=>k.endsWith('.ktx2')),originals.map(k=>k+'.ktx2'));
await fs.access(path.join(dest,'earth/height.png'));
let raw=0,source=0,compressed=0,levels=0;
const bytes={bc:0,etc2:0,astc:0};
for(const name of originals){
  source+=(await fs.stat(path.join(src,name))).size;
  const data=new Uint8Array(await fs.readFile(path.join(dest,name+'.ktx2')));
  compressed+=data.byteLength;
  const f=new transcoder.KTX2File(data);
  try{
    assert.ok(f.isValid()&&f.startTranscoding(),name);
    const width=f.getWidth(),height=f.getHeight();
    assert.equal(width%4+height%4,0,name);
    assert.equal(f.getLevels(),Math.floor(Math.log2(Math.max(width,height)))+1,name);
    assert.equal(f.getHasAlpha(),/^arbor\/(canopy|far|sprigs)\.webp$/.test(name),name);
    const targets={
      bc:name==='pelage.jpg'?4:f.isUASTC()?7:2,
      etc2:f.getHasAlpha()?1:0,
      astc:10
    };
    for(let i=0;i<f.getLevels();i++){
      const w=Math.max(1,width>>i),h=Math.max(1,height>>i);
      raw+=4*w*h;
      levels++;
      for(const [label,id] of Object.entries(targets)){
        const size=f.getImageTranscodedSizeInBytes(i,0,0,id);
        assert.equal(size,Math.ceil(w/4)*Math.ceil(h/4)*([0,2,4].includes(id)?8:16),name);
        const pixels=new Uint8Array(size);
        assert.ok(f.transcodeImage(pixels,i,0,0,id,0,-1,-1),name+' mip '+i+' '+label);
        bytes[label]+=size;
      }
    }
  }finally{
    f.close();f.delete();
  }
}
const mib=n=>(n/1048576).toFixed(2)+' MiB';
console.log(originals.length+' matched original files and '+levels+' mip levels verified.');
console.log('Disk  originals '+mib(source)+'   KTX2 '+mib(compressed));
console.log('Mip payloads  RGBA8 '+mib(raw)+'   BC '+mib(bytes.bc)+'   ETC2 '+mib(bytes.etc2)+'   ASTC '+mib(bytes.astc));
