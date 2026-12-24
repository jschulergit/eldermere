// Fetch the original sculpts once. Workers receive one species at a time
// from the page, so they need neither asset URLs nor a second binary fetch.
export const contours={};
export function decodeContours(name,raw){
  const species=name==='hart.bin'?['deer']:['goat','fox','rabbit','boar','squirrel'];
  let offset=0;
  for(const key of species){
    const [verts,count]=new Uint32Array(raw,offset,2);
    const points=new Float32Array(raw,offset+=8,3*verts);
    const faces=new Uint32Array(raw,offset+=12*verts,3*count);
    offset+=count*12;
    contours[key]={points,faces};
  }
}
if(typeof document!=='undefined'){
  await Promise.all(['hart.bin','fauna.bin'].map(async name=>{
    decodeContours(name,await (await fetch('assets/'+name)).arrayBuffer());
  }));
}
