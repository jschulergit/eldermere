// Run with node tools/check-relief.mjs. No renderer or external packages.
import assert from 'node:assert/strict';
import {resolveObjectURL} from 'node:buffer';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {pageBaker,reliefPrefetch} from '../reliefPages.js';

const N=2049,side=129,span=10,extent=span/128;
const h=new Uint16Array(N*N),slope=new Uint8Array(N*N*4);
const atlas=new Uint8Array(1024*1024);
let seed=2739;
function next(){return (seed=Math.imul(1664525,seed)+1013904223>>>0)>>>24;}
for(let i=0;i<h.length;i++){
  h[i]=8160+next()*4;
  slope[4*i+1]=255-(next()&63);
  slope[4*i+3]=next();
}
for(let i=0;i<atlas.length;i++)atlas[i]=next();

// Hashes from the scalar builder at 069fa58. Include the two extreme
// survey rows, where some samples in the one-vertex apron are outside.
const fixtures=[
  [-1280,-1280,'34218de18bd26fc1b862a8cb447ac1dd5eb76d9912f6d57906c3043f59ddb7d1'],
  [1270,1270,'dffb0ab67f2af1389c303f585adacb21ba4fa8e62da56fa4c6be05cfa9276fb4'],
  [-200,810,'afa4f747657a0953e5b5c500fac69342b880001d2b9d1411e069d5eb0bd50f21'],
  [0,0,'bd69c6588568ca809dde876eddd7daf59413f0b96f5798e77ba37583a43eb9d8'],
  [100,-530,'8af318cfb058e67850117fc42eba3d447879a887c306c6037ab1a870b8c292b5']
];
const bake=pageBaker(atlas,side,extent),fine=new Uint8Array(side*side*4);
for(const [x,z,digest] of fixtures){
  bake(x,z,h,slope,N,0,0,fine,0);
  assert.equal(createHash('sha256').update(fine).digest('hex'),digest);
}

// Execute the viewer's blob in an isolated context, flushing messages
// explicitly to avoid depending on the timing of asynchronous workers.
let flush;
const previous=globalThis.Worker;
globalThis.Worker=class {
  constructor(url){
    const source=resolveObjectURL(url).text(),messages=[];
    this.postMessage=data=>messages.push(structuredClone(data));
    const self={postMessage:(data,transfer)=>this.onmessage({data:structuredClone(data,{transfer})})};
    flush=async()=>{
      if(!self.onmessage)runInNewContext(await source,{self});
      while(messages.length)self.onmessage({data:messages.shift()});
    };
  }
  terminate(){}
};
const key=(x,z)=>z*1024+x,pages=new Map();
const predictor=reliefPrefetch({atlas,side,extent,h,slope,N,span,key,pages});
try{
  predictor.predict({x:-200,z:810});
  predictor.predict({x:-195,z:811});
  predictor.predict({x:-192,z:814});
  await flush();
  assert.ok(predictor.ready.size>0&&predictor.ready.size<=16);
  assert.equal(pages.size,0,'predictions must never change the active page table');
  for(const [id,pixels] of predictor.ready){
    const z=Math.floor((id+512)/1024),x=id-z*1024;
    bake(x*span,z*span,h,slope,N,0,0,fine,0);
    assert.deepEqual(pixels,fine);
  }
  console.log(fixtures.length,'reference tiles and',predictor.ready.size,'predicted tiles matched byte for byte.');
}finally{
  predictor.stop();
  if(previous)globalThis.Worker=previous;else delete globalThis.Worker;
}
