// Dyadic lattice over the original 1.25 m survey. Each thread considers a
// possible leaf, including its parent and neighbouring LODs. Only visible
// leaves enter an indirect draw, independently for the viewer and the sun.
export const grid=32, candidates=12*1024;
export function gridIndices(){
  const indices=new Uint16Array(6*grid*grid);
  let n=0;
  // Small blocks keep the shared lattice inside the post-transform cache.
  for(let j=0;j<grid;j+=8)for(let i=0;i<grid;i+=8)
  for(let z=j;z<j+8;z++)for(let x=i;x<i+8;x++){
    const a=z*(grid+1)+x,b=a+grid+1;
    indices[n++]=a;indices[n++]=b;indices[n++]=a+1;
    indices[n++]=a+1;indices[n++]=b;indices[n++]=b+1;
  }
  return indices;
}

// One pair of 16-bit bounds per 10m cell. Coarser cells reduce them in
// place. The low bit marks an inland shore that must stay at survey resolution.
export function terrainHierarchy({h,pondMask}){
  const data=new Uint32Array(87360);
  for(let z=0;z<256;z++)for(let x=0;x<256;x++){
    let low=65535,high=0,pond=0;
    for(let j=0;j<=8;j++){
      let k=(z*8+j)*2049+x*8;
      for(let i=0;i<=8;i++,k++){
        low=Math.min(low,h[k]);high=Math.max(high,h[k]);
        pond|=pondMask[k];
      }
    }
    // Round the lower bound down by at most 1/128 m to store the pond flag.
    data[x+256*z]=low|(high<<16);
    if(pond) data[x+256*z]|=1;
    else data[x+256*z]&=~1;
  }
  for(let n=256,offset=0;n>8;offset+=n*n,n>>=1){
    let k=offset+n*n;
    for(let z=0;z<n;z+=2)for(let x=0;x<n;x+=2){
      const i=offset+x+z*n;
      const a=data[i],b=data[i+1],c=data[i+n],d=data[i+n+1];
      const low=Math.min(a&65534,b&65534,c&65534,d&65534);
      const high=Math.max(a>>>16,b>>>16,c>>>16,d>>>16);
      data[k++]=low|(high<<16)|((a|b|c|d)&1);
    }
  }
  return data;
}
export const fieldWGSL=`
struct Earth {
  // snapped X, effective altitude, snapped Z and virtual texture reach
  focus:vec4f,
  tiles:array<vec4i,256>
};
struct Leaf { corner:vec2f, pitch:f32, seams:u32 };
@group(1) @binding(0) var<uniform> earth:Earth;
@group(1) @binding(1) var site:texture_2d<f32>;
@group(1) @binding(2) var gradient:texture_2d<f32>;
@group(1) @binding(3) var biome:texture_2d<f32>;
@group(1) @binding(4) var flow:texture_2d<f32>;
@group(1) @binding(5) var relief:texture_2d_array<f32>;
@group(1) @binding(6) var clamped:sampler;
@group(1) @binding(7) var repeating:sampler;
@group(1) @binding(8) var pigments:texture_2d_array<f32>;
@group(1) @binding(9) var grain:texture_2d_array<f32>;
@group(1) @binding(10) var strata:texture_2d<f32>;

fn survey(p:vec2f)->vec4f{
  let t=clamp(p*.8+1024.,vec2f(0.),vec2f(2048.));
  let i=min(vec2i(t),vec2i(2047));
  let f=t-vec2f(i);
  let a=textureLoad(site,i,0);
  let b=textureLoad(site,i+vec2i(1,0),0);
  let c=textureLoad(site,i+vec2i(0,1),0);
  let d=textureLoad(site,i+vec2i(1),0);
  let v=select(d+(c-d)*(1.-f.x)+(b-d)*(1.-f.y),a+(b-a)*f.x+(c-a)*f.y,f.x+f.y<1.);
  let gain=mix(mix(a.a,b.a,f.x),mix(c.a,d.a,f.x),f.y);
  return vec4f(dot(v.rg,vec2f(510.,255./128.))-64.,v.b,gain,0.);
}
fn earthUV(p:vec2f)->vec2f{return (p*.8+1024.5)/2049.;}
fn hillside(p:vec2f)->vec3f{
  let s=textureSampleLevel(gradient,clamped,earthUV(p),0.).rg*255.-128.;
  return vec3f(s.x,sqrt(max(1.,16129.-dot(s,s))),s.y)/127.;
}
// The grass compute pass samples the same elevations as the ground
// vertices without duplicating the GPU field or its streaming updates.
fn landContact(p:vec2f)->vec4f{
  let h=survey(p);
  let distanceXZ=distance(earth.focus.xz,p);
  let strength=h.z*(1.-smoothstep(280.,430.,distanceXZ));
  var displacementSlope=vec2f(0.);
  var cavity=1.;
  var rise=(textureSampleLevel(flow,repeating,p/128.+.5/512.,0.).r*255.-128.)/1550.;
  if(distanceXZ<30.){
    let key=vec2i(floor(p*.1));
    let tile=earth.tiles[u32((key.x&15)+16*(key.y&15))];
    if(tile.z!=0&&all(tile.xy==key)){
      let uv=((p-vec2f(key)*10.)*12.8+.5)/129.;
      let detail=textureSampleLevel(relief,clamped,uv,tile.z-1,0.);
      let gain=1.-smoothstep(22.,30.,distanceXZ);
      rise+=(detail.x-.5)*gain/3.4;
      displacementSlope=(detail.yz-.5)*2.*gain*strength;
      cavity=mix(1.,detail.w,gain*strength);
    }
  }
  return vec4f(h.x+strength*rise,displacementSlope,cavity);
}
fn soilHeight(p:vec2f)->f32{return landContact(p).x;}
`;

export const selectionWGSL=`
struct DrawArgs {
  indices:u32, count:atomic<u32>, start:u32, base:i32, first:u32
};
@group(2) @binding(0) var<storage,read> ranges:array<u32>;
@group(2) @binding(1) var<storage,read_write> leaves:array<Leaf>;
@group(2) @binding(2) var<storage,read_write> shadows:array<Leaf>;
@group(2) @binding(3) var<storage,read_write> draws:array<DrawArgs,6>;
@group(2) @binding(4) var<storage,read_write> middle:array<Leaf>;
@group(2) @binding(5) var<storage,read_write> horizon:array<Leaf>;
@group(2) @binding(6) var<storage,read_write> mirrored:array<Leaf>;
@group(2) @binding(7) var<storage,read_write> pondLeaves:array<Leaf>;

fn box(l:u32,cell:vec2u)->u32{
  let offsets=array(0u,65536u,81920u,86016u,87040u,87296u);
  let idx=clamp(l,3u,8u)-3u;
  let xy=cell>>vec2u(max(l,3u)-l);
  return ranges[offsets[idx]+xy.x+xy.y*(256u>>idx)];
}
fn split(l:u32,cell:vec2u)->bool{
  if(l==0u){return false;}
  if(l>5u){
    let packed=box(l,cell);
    // Even one mixed coastal or pond cell pins this node to its children.
    if(((packed&65534u)<=8192u && (packed>>16u)>8192u)||(packed&1u)!=0u){return true;}
  }
  let limits=array(0.,10.,24.,58.,117.,240.,458.,892.,1420.);
  let width=1.25*f32(1u<<l);
  let delta=abs((vec2f(cell)+.5)*width-1280.-earth.focus.xz);
  let d=max(delta-.5*width,vec2f(0.));
  let r=limits[l]*clamp(.55+.15*g.sky.w,.55,1.);
  return dot(d,d)+earth.focus.y*earth.focus.y<r*r;
}
fn stitch(l:u32,cell:vec2i)->u32{
  if(any(cell<vec2i(0))||any(cell>=vec2i(i32(2048u>>l)))){return 1u;}
  var stride=1u;
  for(var k=l+1u;k<=8u;k++){
    if(split(k,vec2u(cell)>>vec2u(k-l))){break;}
    stride*=2u;
  }
  return stride;
}
fn inView(vp:mat4x4f,center:vec3f,halfSize:vec3f,scale:f32)->bool{
  let projected=vp*vec4f(center,1.);
  let span=abs(vp[0])*halfSize.x+abs(vp[1])*halfSize.y+abs(vp[2])*halfSize.z;
  return all(abs(projected.xy)*scale<=vec2f(projected.w+span.w)+span.xy)
      && projected.z>=-span.z && projected.z-span.z<=projected.w+span.w;
}
@compute @workgroup_size(64)
fn selectLand(@builtin(global_invocation_id) id:vec3u){
  // Five moving 32x32 windows, then the complete 64, 32, 16, 8 grids.
  let block=id.x/1024u;
  let l=select(min(block,5u),block-3u,block>=9u);
  let side=select(32u,64u,l==5u);
  let tid=id.x-select(block,5u,l==5u)*1024u;
  let width=1.25*f32(1u<<l);
  var t=vec2i(i32(tid%side),i32(tid/side));
  if(l<5u){t+=vec2i(floor((earth.focus.xz+1280.)/width))-16;}
  if(any(t<vec2i(0))||any(t>=vec2i(i32(2048u>>l)))){return;}
  let cell=vec2u(t);
  let bound=box(l,cell);
  let high=f32(bound>>16u)/128.-64.;
  if(high<=0.||split(l,cell)){return;}
  if(l<8u&&!split(l+1u,cell>>vec2u(1u))){return;}
  let low=f32(bound&65534u)/128.-64.;
  let xz=(vec2f(cell)+.5)*width-1280.;
  let center=vec3f(xz.x,.5*(low+high),xz.y);
  let halfSize=vec3f(width*.5,.5*(high-low)+.32,width*.5);
  let reflected=vec3f(center.x,-center.y,center.z);
  // The mirror overscans both axes. Retain the old, wider guard around
  // reflected bounds solely for main-view Hi-Z eligibility at the edges.
  let mirror=g.moon.w>=0.&&inView(g.vp,reflected,halfSize,.90);
  var pool=false;
  for(var j=0;j<2;j++){
    let level=g.ponds[j];
    if(level>0.&&high+.32>=level-.012&&inView(g.vp,reflected+vec3f(0.,2.*level,0.),halfSize,.90)){
      pool=true;break;
    }
  }
  let guard=vec3f(.08*distance(g.eye.xyz,reflected));
  let overlap=mirror||pool||(g.moon.w>=0.&&inView(g.vp,reflected,halfSize+guard,1.));
  let visible=inView(g.vp,center,halfSize,1.)&&(overlap||!occluded(center,length(halfSize)));
  let a=g.shadowVP*vec4f(center,1.);
  let b=g.midVP*vec4f(center,1.);
  let c=g.farVP*vec4f(center,1.);
  let radius=length(halfSize);
  let close=length(a.xy)<1.+radius*g.wind.w;
  let mid=length(b.xy)<1.+radius*g.cascade.x&&
    (length(a.xy)+radius*g.wind.w>.52||abs(a.z-.5)>.40);
  let far=length(c.xy)<1.+radius*g.cascade.y&&
    (length(b.xy)+radius*g.cascade.x>.49||abs(b.z-.5)>.40);
  if(!visible&&!mirror&&!pool&&!close&&!mid&&!far){return;}
  let seams=stitch(l,t+vec2i(0,-1))|(stitch(l,t+vec2i(0,1))<<8u)|
            (stitch(l,t+vec2i(-1,0))<<16u)|(stitch(l,t+vec2i(1,0))<<24u);
  let leaf=Leaf(xz-.5*width,width/32.,seams);
  if(visible){leaves[atomicAdd(&draws[0].count,1u)]=leaf;}
  if(mirror){mirrored[atomicAdd(&draws[4].count,1u)]=leaf;}
  if(pool){pondLeaves[atomicAdd(&draws[5].count,1u)]=leaf;}
  if(close){shadows[atomicAdd(&draws[1].count,1u)]=leaf;}
  if(mid){middle[atomicAdd(&draws[2].count,1u)]=leaf;}
  if(far){horizon[atomicAdd(&draws[3].count,1u)]=leaf;}
}
`;

export const terrainVertex=`
@group(2) @binding(0) var<storage,read> visibleLeaves:array<Leaf>;
struct GroundVertex {
  @builtin(position) clip:vec4f,
  @location(0) position:vec3f,
  @location(1) face:vec3f,
  @location(2) cavity:f32,
  @location(3) previous:vec4f,
  @location(4) current:vec4f
}
fn pointAt(vertex:u32,instance:u32)->GroundVertex{
  let cell=visibleLeaves[instance];
  var ij=vec2u(vertex%33u,vertex/33u);
  // Collapse odd boundary vertices onto the coarser neighbour. No seams
  // or second layer of polygons along a change in resolution.
  if(ij.y==0u){ij.x-=ij.x%(cell.seams&255u);}
  if(ij.y==32u){ij.x-=ij.x%((cell.seams>>8u)&255u);}
  if(ij.x==0u){ij.y-=ij.y%((cell.seams>>16u)&255u);}
  if(ij.x==32u){ij.y-=ij.y%(cell.seams>>24u);}
  let p=cell.corner+vec2f(ij)*cell.pitch;
  let contact=landContact(p);
  let pos=vec3f(p.x,contact.x,p.y);
  let normal=hillside(p)+vec3f(contact.y,0.,contact.z);
  let cavity=contact.w;
  let now=g.vp*vec4f(pos,1.);
  return GroundVertex(now,pos,normalize(normal),cavity,g.prevVP*vec4f(pos,1.),now);
}
@vertex fn terrainVS(@builtin(vertex_index) i:u32,@builtin(instance_index) instance:u32)->GroundVertex{
  return pointAt(i,instance);
}
@vertex fn terrainShadow(@builtin(vertex_index) i:u32,@builtin(instance_index) instance:u32)->@builtin(position) vec4f{
  return g.shadowVP*vec4f(pointAt(i,instance).position,1.);
}
`;
