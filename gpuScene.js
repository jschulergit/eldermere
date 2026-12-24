import * as T from 'three';
import {code,depthState,colourTargets,gpuBuffer,bind} from './gpuShared.js';

// One batch per mesh and one compacted instance list per pass. Starting
// the vertex buffer at a batch's slot also works without indirect-first-instance.
const structs=`
struct Actor {
  world:mat4x4f, previous:mat4x4f, tint:vec4f,
  // material class, joint base or LOD, group index, casting flag
  info:vec4f, sphere:vec4f, extra:vec4f
}
@group(1) @binding(0) var<storage, read> actors:array<Actor>;
`;
// All levels of a tree partition one blue-noise rank. Use exactly the
// same capsule, bands and centre for culling and for both raster passes.
const forestLOD=`
fn bands(a:Actor)->vec3f{
  let eye=vec3f(g.eye.x,select(g.eye.y,2.*g.moon.w-g.eye.y,g.size.z<0.),g.eye.z);
  let delta=abs(eye-a.sphere.xyz);
  let h=a.world[1].y;
  let stem=min(a.extra.x*.54,clamp(h*1.47,12.,26.));
  let capsule=vec3f(delta.x,max(0.,delta.y-h*.5),delta.z);
  let d=length(delta)/g.wind.z;
  let distances=vec3f(length(capsule)/g.wind.z,d,d);
  return smoothstep(vec3f(.82),vec3f(1.18),distances/max(vec3f(.001),vec3f(stem,a.extra.x,a.extra.y)));
}
`;
const cull=code+structs+forestLOD+`
struct Command { count:u32, n:atomic<u32>, start:u32, base:i32, first:u32, slot:u32 }
@group(1) @binding(1) var<storage,read_write> draws:array<Command>;
@group(1) @binding(2) var<storage,read_write> shadows:array<Command>;
@group(1) @binding(3) var<storage,read_write> visibleIds:array<u32>;
@group(1) @binding(4) var<storage,read_write> shadowIds:array<u32>;
@group(1) @binding(5) var<uniform> population:vec4u;
@compute @workgroup_size(64)
fn filterInstances(@builtin(global_invocation_id) gid:vec3u){
  let i=gid.x;
  if(i>=population.x){return;}
  let a=actors[i];
  let center=a.sphere.xyz;let r=a.sphere.w;
  let group=u32(a.info.z);
  let offset=draws[group].slot;
  let d=distance(center,g.eye.xyz);
  if(a.info.x==2.&&d<=a.extra.y*g.wind.z*.82){return;}
  if(a.info.x==1.){
    let edge=bands(a);
    if((a.info.y==1. && edge.y<=edge.z)||(a.info.y==0. && edge.y>=1.)||(a.info.y==2. && edge.x>=1.)){return;}
  }
  if(a.info.w>0.){
    // Independent compact lists, including objects outside the camera
    // frustum which can cast into it. Skip only the fully covered disk.
    let point=vec4f(center,1.);
    let near=g.shadowVP*point;
    let mid=g.midVP*point;
    let far=g.farVP*point;
    let c0=length(near.xy);let c1=length(mid.xy);
    let nearBound=r*g.wind.w;
    let midBound=r*g.cascade.x;
    if(c0<1.+nearBound){shadowIds[offset+atomicAdd(&shadows[group].n,1u)]=i;}
    if(c1<1.+midBound&&(c0+nearBound>.52||abs(near.z-.5)>.40)){
      shadowIds[population.y+offset+atomicAdd(&shadows[population.z+group].n,1u)]=i;
    }
    if(length(far.xy)<1.+r*g.cascade.y&&(c1+midBound>.49||abs(mid.z-.5)>.40)){
      shadowIds[2u*population.y+offset+atomicAdd(&shadows[2u*population.z+group].n,1u)]=i;
    }
  }
  let p=g.vp*vec4f(center,1.);
  let tan=vec2f(g.clip.z*g.size.y/g.size.x,g.clip.z);
  let pad=r*sqrt(1.+tan*tan);
  let inMain=p.w>=-r&&p.w<=g.clip.y+r&&all(abs(p.xy)<=p.w+pad);
  let mirror=g.vp*vec4f(center.x,-center.y,center.z,1.);
  let reflected=g.moon.w>=0.&&center.y+r>=-.012&&mirror.w>=-r&&all(abs(mirror.xy)*.90<=mirror.w+pad);
  // The union used to keep some edge cards alive for the opposite view.
  // A wide billboard corner can extend beyond the nominal tree radius.
  let guard=select(r,1.22*r,a.info.x==2.);
  let margin=guard*sqrt(1.+tan*tan);
  var pool=false;
  var poolEdge=false;
  // Both elevated projections can reuse this compact list. Keep each
  // instance at most once even if both catchments can see it.
  for(var j=0;j<2;j++){
    let level=g.ponds[j];
    if(level<=0.){continue;}
    let q=mirror+g.vp[1]*(2.*level);
    pool=pool||(center.y+r>=level-.012&&q.w>=-r&&all(abs(q.xy)*.90<=q.w+pad));
    poolEdge=poolEdge||(inMain&&center.y+guard>=level-.012&&q.w>=-guard&&all(abs(q.xy)*.90<=q.w+margin));
  }
  let mainEdge=(reflected||pool)&&p.w>=-guard&&p.w<=g.clip.y+guard&&all(abs(p.xy)<=p.w+margin);
  let mirrorEdge=inMain&&g.moon.w>=0.&&center.y+guard>=-.012&&mirror.w>=-guard&&all(abs(mirror.xy)*.90<=mirror.w+margin);
  // Reserve independent counts in the same bindings. Keep the old conservative
  // Hi-Z exemption for candidates shared by the two projections.
  let visible=mainEdge||(inMain&&(r>=95.||!occluded(center,r)));
  if(visible){
    visibleIds[offset+atomicAdd(&draws[group].n,1u)]=i;
  }
  if(reflected||(visible&&mirrorEdge)){
    visibleIds[population.y+offset+atomicAdd(&draws[population.z+group].n,1u)]=i;
  }
  if(pool||(visible&&poolEdge)){
    visibleIds[2u*population.y+offset+atomicAdd(&draws[2u*population.z+group].n,1u)]=i;
  }
}
`;
const materialWGSL=code+structs+forestLOD+`
override sunPass:bool=false;
struct Bone { current:mat4x4f, old:mat4x4f }
@group(1) @binding(1) var<storage,read> bones:array<Bone>;
@group(2) @binding(0) var repeatS:sampler;
@group(2) @binding(1) var baseColour:texture_2d<f32>;
@group(2) @binding(2) var normalTex:texture_2d<f32>;
@group(2) @binding(3) var barkColour:texture_2d<f32>;
@group(2) @binding(4) var barkNormal:texture_2d<f32>;
@group(2) @binding(5) var treeRank:texture_2d<f32>;
@group(2) @binding(6) var poreNormal:texture_2d<f32>;
@group(2) @binding(7) var occlusionRoughness:texture_2d<f32>;
struct Finish{
  relief:vec4f, // normal strength XY, fine repeat and gain
  uv:vec4f,     // normal repeat XY and offset XY
  surface:vec4f, // AO strength, roughness, metalness, mapped surface
  scan:vec4f, // bark scan extent in metres, median height and depth
  grain:vec4f // bark gain, mortar depth in UV units, interior lighting
}
@group(2) @binding(8) var<uniform> finish:Finish;
struct Vertex {
  @location(0) pos:vec4f, @location(1) norm:vec4f, @location(2) uv:vec2f,
  @location(3) pigment:vec4f, @location(4) id:u32
}
struct Surface {
  @builtin(position) clip:vec4f,
  @location(0) point:vec3f, @location(1) normal:vec3f,
  @location(2) uv:vec2f, @location(3) pigment:vec4f,
  @location(4) params:vec4f, @location(5) oldClip:vec4f,
  @location(6) currentClip:vec4f, @location(7) @interpolate(flat) kind:u32
}
fn windAt(p:vec3f,t:f32)->vec2f{
  let wave=sin(dot(p.xz,vec2f(.178,.062))-.98*t+sin(dot(p.xz,vec2f(.031,-.103))+t*.17));
  return vec2f(.94,.36)*(.14+.92*smoothstep(-.42,.7,wave))+.095*vec2f(sin(t*4.1+p.x),cos(p.z+t*2.45));
}
fn flap(v:Vertex,angles:vec2f)->vec3f{
  let span=abs(v.pos.x);
  let arm=vec2f(min(span,v.uv.y)-v.uv.x,max(0.,span-v.uv.y));
  return vec3f(v.pos.w*(v.uv.x+dot(cos(angles),arm)),v.pos.y+dot(sin(angles),arm),v.pos.z);
}
// The distant rig stores two poses per vertex. Interpolate the feeding
// pose before applying stride, hoof lift and tail movement in local space.
fn herdPose(v:Vertex,m:vec4f)->vec4f{
  let gait=v.pos.w;
  let lower=vec3f(0.,v.uv)*m.x;
  return vec4f(v.pos.xyz+lower+vec3f(v.norm.w*m.w,max(0.,gait*m.z),gait*m.y),1.);
}
fn surface(v:Vertex,b:mat4x4f,prior:mat4x4f)->Surface{
  let a=actors[v.id];let k=u32(a.info.x);
  let local=vec4f(v.pos.xyz,1.);
  var world=(a.world*b*local).xyz;
  var history=(a.previous*prior*local).xyz;
  var n=(a.world*b*vec4f(v.norm.xyz,0.)).xyz;
  var pigment=v.pigment*a.tint;
  var uv=v.uv;
  var mask=vec4f(v.pos.w,v.norm.w,a.extra.zw);
  if(k==10u&&v.pos.w!=0.){
    world=(a.world*vec4f(flap(v,a.extra.xy),1.)).xyz;
    history=(a.previous*vec4f(flap(v,a.extra.zw),1.)).xyz;
    let joint=smoothstep(v.uv.y-.06,v.uv.y+.06,abs(v.pos.x));
    let radians=mix(a.extra.x,a.extra.y,joint)*v.pos.w;
    let c=cos(radians);let s=sin(radians);
    let tilted=mat2x2f(c,s,-s,c)*v.norm.xy;
    n=(a.world*vec4f(tilted,v.norm.z,0.)).xyz;
    uv=vec2f(0.);
  }
  if(k==9u){mask=vec4f(v.pos.y,smoothstep(55.,76.,a.world[3].y),0.,0.);}
  if(k==15u){mask=vec4f(v.pos.w,v.pos.xyz);}
  if(k==1u||k==2u){
    let edge=bands(a);
    mask.w=floor(1024.*fract(dot(a.world[3].xz,vec2f(.39407,.121739))));
    if(k==2u){mask=vec4f(mask.x,vec2f(0.,edge.z),mask.w);}
    else if(a.info.y==0.){mask=vec4f(mask.x,vec2f(edge.y,select(1.,edge.x,v.pos.w<0.)),mask.w);}
    else if(a.info.y==1.){mask=vec4f(mask.x,edge.zy,mask.w);}
    else{mask=vec4f(mask.x,vec2f(edge.x,1.),mask.w);}
  }
  if(k==2u){
    let h=a.world[1].y;
    let look=select(normalize(g.eye.xyz-a.sphere.xyz),g.sun.xyz,sunPass);
    let dir=normalize(vec3f(look.x+.00001,0.,look.z));
    let right=vec3f(dir.z,0.,-dir.x);
    let e=asin(clamp(look.y,0.,1.));
    let rise=vec3f(0.,cos(e),0.)-dir*sin(e);
    let slice=min(3.,e*2.29183118);
    let level=min(2.,floor(slice));
    mask.x=smoothstep(.075,.925,slice-level);
    let overhead=smoothstep(1.7,3.,slice);
    let offset=vec2f(a.extra.x%8.,floor(a.extra.x/8.)*4.+level);
    let corner=v.pos.xy*vec2f(select(1.,mix(.54,1.,overhead),a.extra.x<6.),-1.);
    uv=(offset+.5+corner)*.125;
    let card=right*corner.x*a.extra.z-rise*corner.y*mix(1.,a.extra.z,overhead);
    let tip=mix(clamp(.5+1.30*card.y,0.,1.),.76,overhead);
    let bend=.017*h*tip*tip;
    let root=mix(a.world[3].xyz,a.sphere.xyz,.32);
    world=a.sphere.xyz+1.30*h*card;
    history=world+vec3f(windAt(root,g.lastEye.w)*bend,0.).xzy;
    world+=vec3f(windAt(root,g.eye.w)*bend,0.).xzy;
    n=look;
  }else if(k==1u || k==4u){
    let height=length(a.world[1].xyz);
    var sway=v.pos.w;
    if(k==1u){
      sway=height*(.017*pow(max(0.,v.pos.y),2.)+.006*max(0.,v.pos.w));
      if(v.pos.w<0.){
        // Wrap each branch an integer number of times at its scanned
        // scale. The narrowest twigs retain a tighter longitudinal grain.
        let girth=max(.0001,v.pigment.g);
        let width=length(a.world[0].xyz);
        let turns=max(1.,round(girth*width/finish.scan.x));
        let vertical=mix(.34,1.,smoothstep(.12,finish.scan.x,girth*width));
        let shift=fract(vec2f(.417,.737)*mask.w);
        uv=v.uv*vec2f(turns/girth,height/(finish.scan.y*vertical))+shift;
        pigment=vec4f(vec3f(v.pigment.x*(.89+.22*shift.x)),v.pigment.b*width);
      }
    }
    let w=windAt(world,g.eye.w)*sway;
    let old=windAt(history,g.lastEye.w)*sway;
    world+=vec3f(w.x,0.,w.y);history+=vec3f(old.x,0.,old.y);
  }else if(k==6u){
    world=(a.world*herdPose(v,a.extra)).xyz;
    history=(a.previous*herdPose(v,bones[u32(a.info.y)].old[0])).xyz;
    uv=vec2f(0.);
    let flank=v.pigment.w>=2.;
    let amount=v.pigment.w-select(0.,2.,flank);
    pigment=vec4f(min(vec3f(1.),v.pigment.rgb*mix(vec3f(1.),a.tint.rgb,amount)),1.);
    let pattern=a.tint.w;
    if(flank&&pattern>0.){
      let band=v.pos.z+.055*sin(11.*v.pos.y+pattern+6.*v.pos.x);
      var piebald=band< -.21;
      if(pattern>4.5){piebald=abs(band)>.18&&v.pos.y<.61;}
      else if(pattern>3.5){piebald=band>.19;}
      else if(pattern>2.5){piebald=band<.1&&v.pos.y<.64;}
      else if(pattern>1.5){piebald=abs(band)<.17;}
      let mark=select(vec3f(.88,.77,.57),vec3f(.097,.047,.03),a.tint.b>2.);
      if(piebald){pigment=vec4f(mix(pigment.rgb,mark,.91),1.);}
    }
  }
  var out:Surface;
  out.point=world;out.normal=n;out.uv=uv;out.pigment=pigment;out.params=mask;out.kind=k;
  out.currentClip=g.vp*vec4f(world,1.);out.oldClip=g.prevVP*vec4f(history,1.);
  out.clip=out.currentClip;
  if(sunPass){out.clip=g.shadowVP*vec4f(world,1.);}
  return out;
}
const I4=mat4x4f(vec4f(1.,0.,0.,0.),vec4f(0.,1.,0.,0.),vec4f(0.,0.,1.,0.),vec4f(0.,0.,0.,1.));
@vertex fn staticVS(v:Vertex)->Surface{return surface(v,I4,I4);}
@vertex fn skinVS(v:Vertex,@location(5) joints:vec4u,@location(6) weights:vec4f)->Surface{
  let ids=joints+u32(actors[v.id].info.y);
  let w=weights;
  let now=bones[ids.x].current*w.x+bones[ids.y].current*w.y+bones[ids.z].current*w.z+bones[ids.w].current*w.w;
  let old=bones[ids.x].old*w.x+bones[ids.y].old*w.y+bones[ids.z].old*w.z+bones[ids.w].old*w.w;
  return surface(v,now,old);
}
fn canopyUV(s:Surface)->vec2f{
  var uv=s.uv;
  // Blend adjoining atlas elevations independently of the model transition.
  if(s.kind==2u&&s.params.x>0.){
    let pixel=vec2u(s.clip.yx)+vec2u(13u,7u);
    let rank=(textureLoad(treeRank,pixel%32u,0).r*255.+.5)/256.;
    if(rank<s.params.x){uv.y+=.125;}
  }
  return uv;
}
fn reject(s:Surface,alpha:f32)->bool{
  let wood=s.kind==1u&&s.params.x<0.;
  if(s.kind==1u||s.kind==2u){
    if(g.wind.y>0. && distance(s.point.xz,g.eye.xz)<37.&&(s.kind==2u||s.point.y>g.eye.y-4.)){return true;}
    if(s.params.y>0.||s.params.z<1.){
      let seed=u32(round(s.params.w));
      let pixel=vec2u(s.clip.xy)+vec2u(seed%32u,seed/32u);
      let rank=(textureLoad(treeRank,pixel%32u,0).r*255.+.5)/256.;
      if(rank<s.params.y||rank>=s.params.z){return true;}
    }
  }
  if(s.kind==2u && (min(fract(s.uv.x*8.),fract(s.uv.y*8.))<.011 || max(fract(s.uv.x*8.),fract(s.uv.y*8.))>.989)){return true;}
  return !wood && alpha<select(.24,.38,s.kind==1u||s.kind==2u);
}
@fragment fn shadowFS(s:Surface){
  let alpha=textureSampleGrad(baseColour,repeatS,canopyUV(s),dpdx(s.uv),dpdy(s.uv)).a;
  if(reject(s,alpha)){discard;}
}
// All six mammals share six authored zones: undercoat, eyes and muzzle,
// ear cartilage, antlers or horns, hooves, and individual tapered guard hairs.
// The guard triangles inherit the skin normal on *both* sides. Winding
// changes around the silhouette and must not turn the rim black.
fn coatLight(s:Surface,dx:vec3f,dy:vec3f,uvx:vec2f,uvy:vec2f,grain:f32,dg:vec2f)->vec3f{
  let zone=s.params.x;
  let wet=zone>.5&&zone<1.5;
  let eye=wet&&s.params.y>.5;
  let ear=zone>1.5&&zone<2.5;
  let horn=zone>2.5&&zone<3.5;
  let hoof=zone>3.5&&zone<4.5;
  let guard=zone>4.5;
  let fur=zone<.5||ear||guard;
  let p=s.point;
  let v=normalize(g.eye.xyz-p);
  var n=normalize(s.normal+vec3f(0.,1.e-7,0.));
  if(!guard&&dot(n,v)<0.){n=-n;}

  // Preserve longer locks after the submillimetre fibres have filtered
  // into their mip levels. The same map stretched along the bone growth
  // direction gives the antlers a fluted surface and worn pale tips.
  let scale=select(vec2f(.224,.36),vec2f(.45,.17),horn);
  let u=s.uv*scale;
  let a=uvx*scale;
  let b=uvy*scale;
  let delta=max(1./4096.,.46*length(vec2f(a.x,b.x)));
  let ridge=textureSampleGrad(baseColour,repeatS,u,a*.74,b*.74).r-.505;
  let left=textureSampleGrad(baseColour,repeatS,u-vec2f(delta,0.),a,b).r;
  let right=textureSampleGrad(baseColour,repeatS,u+vec2f(delta,0.),a,b).r;
  let relief=select(.94,.71,horn);
  let slope=dg+(right-left)*.5*relief*vec2f(a.x,b.x)/delta;
  let grainMix=grain+relief*ridge;
  var base=s.pigment.rgb;
  if(fur){
    base=mix(base,vec3f(dot(base,vec3f(.2126,.7152,.0722))),.16);
    base*=clamp(1.+1.84*grainMix,.39,1.81);
    if(guard){base*=mix(.83,1.42,s.params.y);}
  }else if(horn){
    base*=clamp(.9+1.26*grainMix,.52,1.47);
  }else{base*=max(.72,1.+.22*grain);}
  let d1=cross(dy,n);
  let d2=cross(n,dx);
  let area=dot(dx,d1);
  let grad=sign(area)*(slope.x*d1+slope.y*d2);
  let amplitude=select(select(.000075,.00148,horn),.00057,fur);
  n=normalize(n*max(1.e-9,abs(area))-amplitude*grad);

  let l=g.sun.xyz;
  let h=normalize(l+v+vec3f(0.,.00001,0.));
  let ndv=clamp(dot(n,v),0.,1.);
  let ndl=dot(n,l);
  let cosine=max(0.,ndl);
  let rim=1.-ndv;
  let through=max(0.,-dot(l,v));
  let key=g.key.rgb*shadeAt(p+n*.012);
  let fill=mix(g.ground.rgb,g.sky.rgb,n.y*.5+.5);
  var color=base*(fill+key*cosine)*.31830989;

  // GGX with correlated visibility. The smooth cornea keeps a small
  // catchlight while the nose, bone and dry keratin have wider lobes.
  var rough=clamp(.765-grainMix*.44,.52,.95);
  if(wet){rough=select(.274,.145,eye);}
  if(horn){rough=clamp(.63-.34*grainMix,.46,.78);}
  if(hoof){rough=.48;}
  let a2=rough*rough*rough*rough;
  let nh=clamp(dot(n,h),0.,1.);
  let den=1.-(1.-a2)*nh*nh;
  let vis=.5/max(.0001,cosine*sqrt(ndv*ndv*(1.-a2)+a2)+ndv*sqrt(cosine*cosine*(1.-a2)+a2));
  let f0=select(.04,.023,wet);
  let fresnel=f0+(1.-f0)*pow(1.-clamp(dot(h,v),0.,1.),5.);
  let response=min(.87,.31830989*a2*cosine*vis*fresnel/(den*den));
  color+=key*response*select(1.,.39,fur);
  if(fur){
    // Tangent follows the groomed flow through the pose. Back-lit fibres
    // carry a softer longitudinal highlight than the underlying skin.
    let tangent=dy*uvx.x-dx*uvy.x;
    let stretch=dot(tangent,h)*inverseSqrt(max(dot(tangent,tangent),1.e-19));
    let sheen=pow(max(0.,1.-stretch*stretch),11.);
    let edge=pow(rim,2.66);
    let scatter=.039+.42*through*through+.173*cosine;
    let strand=select(.81+grainMix,.94+.47*grainMix,guard);
    let transmission=sqrt(base+vec3f(.068,.044,.024));
    color*=vec3f(.73,.79,.845);
    color+=key*transmission*(.015*sheen*cosine*(.27+.73*rim)+scatter*edge*max(0.,strand));
    if(ear){color+=vec3f(.28,.048,.016)*key*(.34+.66*through)*max(0.,-ndl);}
  }
  if(wet){
    let bounce=reflect(-v,n);
    let sky=smoothstep(.06,.41,bounce.y);
    let film=select(.94,.81,eye);
    color+=g.sky.rgb*vec3f(.055,.061,.092)*film*(.26+rim*rim*1.2)*sky;
    color+=key*vec3f(.135,.111,.075)*pow(rim,4.)*(.22+through);
  }
  return color+lamplight(p,n,base,rough);
}
// Interior fixtures are attached to their room materials. Their light
// cannot leak through the outer wall onto roads or nearby houses.
fn pool(v:vec3f,n:vec3f,falloff:f32)->f32{
  let r2=dot(v,v);
  let facing=max(0.,dot(n,v)*inverseSqrt(r2+.006));
  return (.18+.97*facing)/(1.+falloff*r2);
}
fn interiorLight(p:vec3f,n:vec3f,room:f32)->vec3f{
  var q=p-vec3f(-135.,51.,-108.);
  var N=n;
  if(room==1.){
    let c=cos(.034);let s=sin(.034);
    let toNave=mat2x2f(c,s,-s,c);
    let local=p-vec3f(-154.,5.,25.);
    q=vec3f(toNave*local.xz,local.y).xzy;
    N=vec3f(toNave*n.xz,n.y).xzy;
  }
  N.x*=select(-1.,1.,q.x>=0.);
  q.x=abs(q.x);
  if(room==1.){
    let inside=(1.-smoothstep(5.2,6.1,q.x))*(1.-smoothstep(9.85,10.56,abs(q.z)))*
               (1.-smoothstep(10.,15.,q.y+q.x*.51));
    let high=select(vec3f(0.,10.35,-3.75),vec3f(0.,7.13,2.35),q.z>-.7);
    let taper=vec3f(4.41,3.83,4.16*floor(q.z/4.16)+2.08);
    let warm=.82*pool(vec3f(1.9,2.6,-6.77)-q,N,.62)+.71*pool(high-q,N,.36)+
             .79*pool(taper-q,N,1.64);
    return vec3f(1.,.516,.147)*(warm*inside*(1.+.65*g.sun.w));
  }
  let walls=min(8.25-q.x,min(q.z+3.95,8.8-q.z));
  let inside=smoothstep(-.14,.72,walls)*(1.-smoothstep(6.45,9.42,q.y));
  let warm=vec3f(1.,.58,.26)*.91*pool(vec3f(0.,5.24,3.)-q,N,.091)+
           vec3f(1.,.43,.14)*1.78*pool(vec3f(2.2,2.91,-2.3)-q,N,.66)+
           vec3f(1.,.46,.18)*.71*pool(vec3f(4.15,1.83,3.6)-q,N,.91)+
           vec3f(1.,.51,.24)*.57*pool(vec3f(5.46,3.6,1.02)-q,N,.47);
  return warm*inside*(1.+.39*g.sun.w);
}
// A short height trace uses the same UVs as colour and normals. The
// bark scan carries height in R. On paving, the R cavity mask traces
// the worn lip of each block down to the recessed mortar.
fn reliefUV(uv:vec2f,ray:vec3f,meters:f32,radius:f32,wood:bool,gx:vec2f,gy:vec2f)->vec2f{
  let fade=select(1.-smoothstep(6.,21.,meters),
    (1.-smoothstep(1.9,5.4,meters))*smoothstep(.015,.125,radius),wood);
  let amount=fade*smoothstep(.08,.31,ray.z);
  if(amount<.001){return uv;}
  let scale=select(vec2f(finish.grain.y),finish.scan.w/finish.scan.xy,wood);
  let travel=scale*ray.xy/max(select(.3,.49,wood),ray.z)*amount;
  let top=select(1.,.82,wood);
  let start=uv+travel*select(0.,top-finish.scan.z,wood);
  let stepSize=select(1./14.,.055,wood);
  var before=0.;
  let steps=select(14,12,wood);
  for(var i=0;i<=steps;i++){
    let s=f32(i)*stepSize;
    let h=textureSampleGrad(occlusionRoughness,repeatS,start-travel*s,gx,gy).r;
    let gap=top-s-select(smoothstep(.755,.994,h),h,wood);
    if(gap<=0.){
      let t=s-stepSize*clamp(-gap/max(.0001,before-gap),0.,1.);
      return start-travel*max(0.,t);
    }
    before=gap;
  }
  return start-.66*travel;
}
struct Output { @location(0) color:vec4f, @location(1) motion:vec2f }
@fragment fn colourFS(s:Surface,@builtin(front_facing) front:bool)->Output{
  let p=s.point;
  let tree=s.kind==1u;let wood=tree&&s.params.x<0.;
  let sampleUV=canopyUV(s);
  let tex=textureSampleGrad(baseColour,repeatS,sampleUV,dpdx(s.uv),dpdy(s.uv));
  let dx=dpdx(p);let dy=dpdy(p);let uvx=dpdx(s.uv);let uvy=dpdy(s.uv);
  let detail=textureSample(baseColour,repeatS,s.uv.yx*.417+s.uv*vec2f(1.79,.18)).r;
  let gain=tex.r-.505+.62*(detail-.505);
  let dg=vec2f(dpdx(gain),dpdy(gain));
  if(reject(s,tex.a)||(g.size.z<0.&&p.y<g.moon.w-.012)){discard;}
  if(s.kind==14u){
    let radiance=coatLight(s,dx,dy,uvx,uvy,gain,dg);
    return Output(vec4f(haze(radiance,p),1.),velocity(s.currentClip,s.oldClip));
  }
  var base=s.pigment.rgb;
  let facing=normalize(g.eye.xyz-p);
  var n=normalize(s.normal+vec3f(0.,.000001,0.));
  let leaf=(tree&&!wood)||s.kind==4u||s.kind==2u;
  if(!front&&leaf){n=-n;}
  let mapped=finish.surface.w>0.;
  if(mapped&&dot(n,facing)<0.){n=-n;}
  var ao=1.;
  var rough=finish.surface.y;
  let geometric=n;
  if(s.kind==9u){
    let ridge=s.params.y;
    let size=mix(.234,.081,ridge);
    let tile=p*size;
    let u=dx*size;let v=dy*size;
    let w0=pow(abs(n),vec3f(5.));let w=w0/max(.0001,dot(w0,vec3f(1.)));
    let rock=textureSampleGrad(baseColour,repeatS,tile.xz,u.xz,v.xz).rgb*w.y+
             textureSampleGrad(baseColour,repeatS,tile.zy,u.zy,v.zy).rgb*w.x+
             textureSampleGrad(baseColour,repeatS,tile.xy,u.xy,v.xy).rgb*w.z;
    let cover=textureSampleGrad(barkColour,repeatS,tile.xz*.51,u.xz*.51,v.xz*.51).rgb;
    let moss=smoothstep(.43,.78,n.y+.51*(cover.g-.34)+.34*(rock.r-.33))*.85*(1.-smoothstep(90.,216.,p.y))*smoothstep(.28,1.5,p.y);
    var stone=mix(rock*vec3f(1.05,1.25,1.48)+.37*cover+.024,cover*vec3f(1.17,1.29,.86)+.19*rock,moss);
    let seam=abs(fract((p.y*.82+p.x*.19-p.z*.12+.14*sin(p.z*.62+p.x*.94)+.52*(cover.g-.36))*.68)-.55);
    stone*=1.-.24*(1.-smoothstep(.0,.054,seam))*(1.-smoothstep(4.,51.,distance(g.eye.xyz,p)));
    stone*=mix(vec3f(.62,.69,.72),vec3f(1.),smoothstep(.06,.39,p.y+cover.r*.44+rock.b*.18-.16));
    let snow=smoothstep(190.,236.,p.y+104.*(n.y-.63)+(rock.g-.26)*128.)*ridge;
    stone=mix(stone,vec3f(.93,.945,1.),snow);
    let ao=mix(.34+.4*ridge,1.,smoothstep(-.15,.6,s.params.x));
    base*=pow(max(stone,vec3f(.015)),vec3f(2.16))*ao;
    let top=textureSampleGrad(normalTex,repeatS,tile.xz,u.xz,v.xz).xy-.5;
    let side=textureSampleGrad(normalTex,repeatS,tile.zy,u.zy,v.zy).xy-.5;
    let face=textureSampleGrad(normalTex,repeatS,tile.xy,u.xy,v.xy).xy-.5;
    n=normalize(n+1.56*(vec3f(top.x,0.,top.y)*w.y+vec3f(0.,side.y,side.x)*w.x+vec3f(face,0.)*w.z));
  }else{
    // Solve the UV frame once for relief, filtered grain and lighting.
    let a=cross(dy,n);let b=cross(n,dx);
    let u=a*uvx.x+b*uvy.x;let v=a*uvx.y+b*uvy.y;
    let oriented=sign(dot(a,dx));
    let tangent=oriented*u*inverseSqrt(max(1.e-28,dot(u,u)));
    let bitangent=oriented*v*inverseSqrt(max(1.e-28,dot(v,v)));
    let meters=length(g.eye.xyz-p);
    let paving=finish.grain.y>0.;
    var st=sampleUV;
    if(wood||paving){
      let ray=vec3f(dot(tangent,facing),dot(bitangent,facing),dot(n,facing));
      st=reliefUV(st,ray,meters,s.pigment.w,wood,uvx,uvy);
    }
    let normalUV=st*finish.uv.xy+finish.uv.zw;
    let nx=uvx*finish.uv.xy;let ny=uvy*finish.uv.xy;
    var bump=textureSampleGrad(normalTex,repeatS,normalUV,nx,ny).xyz*2.-1.;
    if(mapped){
      let arm=textureSampleGrad(occlusionRoughness,repeatS,st,uvx,uvy).rg;
      ao=mix(1.,arm.x,finish.surface.x);
      rough=clamp(rough*arm.y,.28,1.);
      if(paving){
        let joint=1.-smoothstep(.755,.994,arm.r);
        base*=1.-.68*joint;
        rough=mix(rough,.98,joint);
      }
      let repeat=finish.relief.z;
      let footprint=(abs(nx)+abs(ny))*repeat;
      let gain=finish.relief.w*(1.-smoothstep(.006,.033,max(footprint.x,footprint.y)));
      var grain=vec2f(0.);
      if(gain>.001){
        let fineUV=normalUV*repeat+vec2f(.42,.77);
        grain=textureSampleGrad(poreNormal,repeatS,fineUV,nx*repeat,ny*repeat).rg*2.-1.;
      }
      var slopeXY=(bump.xy+gain*grain)*finish.relief.xy;
      if(paving){
        // Centre a 26 mm bevel on the scanned lip of each paver. It
        // remains visible when the individual stone pores are subpixel.
        let fade=1.-smoothstep(10.,33.,meters);
        slopeXY*=mix(.50,1.,fade);
        if(fade>.001){
          let k=vec2f(.0038,0.);
          let lip=vec2f(
            textureSampleGrad(occlusionRoughness,repeatS,st-k.xy,uvx,uvy).r-
            textureSampleGrad(occlusionRoughness,repeatS,st+k.xy,uvx,uvy).r,
            textureSampleGrad(occlusionRoughness,repeatS,st-k.yx,uvx,uvy).r-
            textureSampleGrad(occlusionRoughness,repeatS,st+k.yx,uvx,uvy).r);
          slopeXY+=lip*(1.50*fade);
        }
        slopeXY*=inverseSqrt(1.+.19*dot(slopeXY,slopeXY));
      }
      bump=vec3f(slopeXY,bump.z);
    }
    if(wood){
      let bark=textureSampleGrad(occlusionRoughness,repeatS,st,uvx,uvy).rgb;
      let close=1.-smoothstep(1.25,8.,meters);
      let extent=1.-smoothstep(24.,90.,meters);
      let pitch=vec2f(5.,4.);
      base*=textureSampleGrad(barkColour,repeatS,st,uvx,uvy).rgb;
      base*=clamp(1.+.74*(bark.r-finish.scan.z),.68,1.22);
      bump=textureSampleGrad(barkNormal,repeatS,st,uvx,uvy).xyz*2.-1.;
      var pores=vec2f(0.);
      if(close>.001){
        pores=textureSampleGrad(barkNormal,repeatS,st*pitch+vec2f(.37,.14),uvx*pitch,uvy*pitch).xy*2.-1.;
      }
      let tilt=bump.xy*mix(.64,finish.grain.x,extent)+pores*.28*close;
      bump=vec3f(tilt,bump.z);
      ao=mix(.34,1.,bark.g);
      rough=clamp(bark.b,.54,.95);
    }else if(paving){base*=textureSampleGrad(baseColour,repeatS,st,uvx,uvy).rgb;}
    else{base*=tex.rgb;}
    if(s.kind==2u){
      let right=vec3f(n.z,0.,-n.x);
      n=normalize(right*bump.x+vec3f(0.,bump.y,0.)+n*bump.z);
    }else{
      let slope=tangent*bump.x+bitangent*bump.y;
      n=normalize(n*max(.25,bump.z)+slope*select(.92,1.,mapped||wood));
    }
  }
  let day=1.-g.sun.w;
  let shade=shadeAt(p+geometric*.016);
  let incidence=dot(g.sun.xyz,n);
  let key=g.key.rgb*shade;
  let ambient=mix(g.ground.rgb,g.sky.rgb,clamp(n.y*.5+.5,0.,1.));
  var rgb=base*(ambient*ao+key*max(0.,incidence)*mix(1.,ao,.28))*.31831;
  if(wood){
    // In deep canopy shade the upward-facing ridges can still see more
    // of the sky than the bottoms of furrows.
    rgb*=clamp(1.+.42*(n.y-geometric.y),.64,1.42);
  }
  if(finish.grain.y>0.){
    rgb*=clamp(1.+.34*dot(n-geometric,vec3f(.66,.55,-.51)),.64,1.25);
  }
  if(mapped||wood){
    // Broad sky sheen on weathered timber and a rough, broken highlight
    // along the faces of masonry. Use the packed G channel per texel.
    let ndl=max(0.,incidence);
    let ndv=clamp(dot(n,facing),.001,1.);
    let h=normalize(g.sun.xyz+facing);
    let ndh=max(0.,dot(n,h));
    let a2=rough*rough*rough*rough;
    let den=1.+(a2-1.)*ndh*ndh;
    let distribution=.31831*a2/max(.00001,den*den);
    let k=.125*(rough+1.)*(rough+1.);
    let visibility=.25/(mix(ndl,1.,k)*mix(ndv,1.,k));
    let f0=mix(vec3f(.039),base,finish.surface.z);
    let fresnel=f0+(1.-f0)*pow(1.-clamp(dot(h,facing),0.,1.),5.);
    let reflected=reflect(-facing,n);
    let sky=mix(g.ground.rgb,g.sky.rgb,smoothstep(-.52,.72,reflected.y));
    // Open sky gives the grain a broad highlight even on shaded planks.
    let softbox=smoothstep(.03,.64,reflected.y)*max(0.,n.y*.38+.62);
    rgb+=g.sky.rgb*f0*softbox*(.50-.30*rough)*ao;
    let edge=pow(1.-ndv,4.);
    rgb+=key*(ndl*distribution*visibility)*fresnel*ao;
    rgb+=sky*(f0+edge*.18)*(.145-.094*rough)*ao;
  }
  if(leaf){
    rgb+=base*key*(.022+.092*max(0.,-incidence)+.06*pow(max(0.,-dot(facing,g.sun.xyz)),3.));
    if(tree||s.kind==2u){rgb*=vec3f(.57,.70,.74);}
  }
  rgb+=lamplight(p,n,base,rough)*ao;
  if(finish.grain.z>0.){
    rgb+=base*interiorLight(p,n,finish.grain.z)*ao;
  }
  if(s.kind==5u){rgb=base;}
  if(s.kind==12u||s.kind==13u){
    let brass=s.kind==12u;
    let amount=select(1.-smoothstep(.055,.101,base.r),1.,brass);
    let v=normalize(g.eye.xyz-p);
    let edge=pow(1.-abs(dot(n,v)),3.);
    let glint=pow(max(0.,dot(normalize(v+g.sun.xyz),n)),42.);
    let scuff=sin(dot(p,vec3f(173.,113.,-57.))+.79*sin(p.y*61.))*sin(dot(p,vec3f(81.,71.,132.)));
    let facets=.45+.35*n.y+.18*n.x;
    let metal=select(vec3f(.68,.753,.86),vec3f(1.,.69,.25),brass);
    let patina=mix(1.,.63+facets*.27,select(.5,1.,brass));
    let sheen=(g.sky.rgb*.025*(.25+facets+edge*1.45)+key*.31*glint)*metal;
    rgb=mix(rgb,rgb*patina*(1.+.06*scuff)+sheen,amount);
  }
  if(s.kind==11u){
    let edge=clamp(abs(dot(n,facing)),0.,1.);
    let flicker=1.+.024*sin(8.4*g.eye.w+p.x*1.3+p.z);
    // Frosted panes are brightest near the wick. Let their perimeter
    // keep an amber gradient and leave the brass and iron unlit inside.
    let pane=vec2f(fract(s.uv.x/.3351)-.5,s.uv.y/.61-.44);
    let wick=exp(-dot(pane*pane,vec2f(2.4,8.1)));
    let glass=vec3f(1.,.307+.163*wick,.049+.057*wick);
    let flame=glass*mix(.069,.62+1.37*wick,g.sun.w)*(.33+.67*edge)*flicker;
    rgb=base*(ambient+.45*key*max(0.,incidence))*.16+flame;
  }
  if(s.kind==7u){rgb+=s.params.x*g.sun.w*vec3f(3.,1.22,.43);}
  if(s.kind==15u){
    // The moving point source is already included in lamplight.
    // Only the glass emits its own light.
    let wick=1.-smoothstep(.015,.25,abs(s.params.z-2.205));
    let glass=vec3f(2.16,.78,.12)+vec3f(.73,.46,.135)*wick;
    rgb+=g.sun.w*s.params.x*glass;
  }
  if(s.kind==8u){rgb=base*1.4;}
  var out:Output;
  out.color=vec4f(haze(rgb,p),1.);
  out.motion=velocity(s.currentClip,s.oldClip);
  return out;
}
`;

const vertexBuffers=[
  {arrayStride:56,attributes:[{shaderLocation:0,offset:0,format:'float32x4'},{shaderLocation:1,offset:16,format:'float32x4'},
    {shaderLocation:2,offset:32,format:'float32x2'},{shaderLocation:3,offset:40,format:'float32x4'}]},
  {arrayStride:4,stepMode:'instance',attributes:[{shaderLocation:4,offset:0,format:'uint32'}]},
  {arrayStride:16,attributes:[{shaderLocation:5,offset:0,format:'uint16x4'},{shaderLocation:6,offset:8,format:'unorm16x4'}]}
];
// Joint IDs are local to one rig. Keep the wide layout for larger skeletons.
// Packed skins always have opaque vertex tint. The vertex fetch supplies the
// missing fourth component as 1, with all RGB and weight precision unchanged.
const packedSkin=[
  {arrayStride:52,attributes:[...vertexBuffers[0].attributes.slice(0,3),{shaderLocation:3,offset:40,format:'float32x3'}]},
  vertexBuffers[1],
  {arrayStride:12,attributes:[{shaderLocation:5,offset:0,format:'uint8x4'},{shaderLocation:6,offset:4,format:'unorm16x4'}]}
];
const U=()=>GPUBufferUsage;
function uploadGeometry(d,g,o,indexPool,reuse){
  const a=g.attributes,n=a.position.count;
  const packed=!!a.skinIndex&&o.skeleton.bones.length<=256;
  const stride=packed?13:14;
  const buffer=reuse?.buffer||d.createBuffer({label:o.name||'Static mesh',size:n*stride*4,mappedAtCreation:true,usage:U().VERTEX|U().COPY_DST});
  const data=reuse?(reuse.stage??=new Float32Array(n*stride)):new Float32Array(buffer.getMappedRange());
  const P=a.position,N=a.normal,C=a.color,A=a.pelage,uv=A||a.uv||a.arbUv;
  let first=0,end=n;
  // A route ribbon publishes the portion of its fixed capacity written this
  // frame. Indexed or normal-bearing meshes keep their full vertex domain.
  if(reuse&&!g.index&&!N&&P.updateRanges?.length){
    first=n;end=0;
    for(const range of P.updateRanges){
      first=Math.min(first,Math.floor(range.start/P.itemSize));
      end=Math.max(end,Math.ceil((range.start+range.count)/P.itemSize));
    }
    end=Math.min(n,end);
  }
  const extra=a.wingJoints||a.flex||a.plantFlex||a.heat||a.lanternGlass||a.gaitWeight;
  const deer=A&&o.name==='deer';
  const radii=deer?[.0205,.019,.028]:o.userData.orbitRadii;
  // Iris and pupil are inset ellipsoids on the model. Their reflected
  // image belongs to a single outer cornea, centred on the orbit bone.
  const eyes=A&&radii?o.skeleton.bones.map((bone,i)=>{
    if(!bone.name.startsWith('Orbit '))return null;
    const bind=o.skeleton.boneInverses[i].clone().invert();
    // Attached skins refresh bindMatrixInverse in world space each frame.
    // The coat is cached in its original local bind pose.
    const center=new T.Vector3().setFromMatrixPosition(bind).applyMatrix4(o.bindMatrix.clone().invert());
    if(deer)center.x*=.94;
    return center;
  }):null;
  for(let j=first,r=first*stride;j<end;j++,r+=stride){
    data[r]=P.getX(j);data[r+1]=P.getY(j);data[r+2]=P.getZ(j);
    data[r+3]=A?A.getZ(j):extra?extra.getX(j):0;
    data[r+4]=N?.getX(j)||0;data[r+5]=N?N.getY(j):1;data[r+6]=N?.getZ(j)||0;
    data[r+7]=a.bedDepth?.getX(j)||a.gaitWeight?.getY(j)||0;
    if(A){
      const zone=A.getZ(j);
      // Eye globes are bound to Orbit bones while the nose shares Skull.
      // The groom appends one root-root-tip triangle per guard hair.
      if(zone===1){
        const eye=eyes?.[a.skinIndex.getX(j)];
        if(eye){
          const x=(data[r]-eye.x)/radii[0]**2,y=(data[r+1]-eye.y)/radii[1]**2,z=(data[r+2]-eye.z)/radii[2]**2;
          const d=Math.max(1.e-5,Math.hypot(x,y,z));
          data[r+4]=x/d;data[r+5]=y/d;data[r+6]=z/d;data[r+7]=1;
        }
      }else if(zone===5)data[r+7]=+((n-j)%3===1);
      else data[r+7]=A.getW(j);
    }
    data[r+8]=a.wingJoints?.getY(j)??uv?.getX(j)??0;
    data[r+9]=a.wingJoints?.getZ(j)??uv?.getY(j)??0;
    if(deer&&A.getZ(j)===3){
      // Map across the tine's profile so the fluting follows each bend
      // all the way to the polished tip.
      data[r+8]=.034*(N.getZ(j)+.44*N.getX(j))+.008*P.getX(j);
    }
    data[r+10]=C?C.getX(j):1;data[r+11]=C?C.getY(j):1;data[r+12]=C?C.getZ(j):1;
    if(!packed)data[r+13]=1;
    if(a.herdMotion){
      // These untextured silhouettes use the UV channels for sagittal
      // pose deltas. Encode the flank flag above the tint's [0,1] range.
      data[r+8]=a.grazingDelta.getY(j);data[r+9]=a.grazingDelta.getZ(j);
      data[r+13]=a.gaitWeight.getZ(j)+2*a.gaitWeight.getW(j);
    }
  }
  if(reuse){
    if(end>first)d.queue.writeBuffer(buffer,first*stride*4,data,first*stride,(end-first)*stride);
    reuse.version=P.version;reuse.normalVersion=N?.version;
    return reuse;
  }
  buffer.unmap();
  const indices=g.index?.array||Uint32Array.from({length:n},(_,i)=>i);
  // The coat cache interns only byte-identical, immutable index arrays.
  // Distinct BufferAttribute wrappers keep independent Three.js disposal.
  const key=A&&g.index?.version===0?indices:null;
  let topology=key&&indexPool.get(key);
  if(!topology){
    topology={key,ib:gpuBuffer(d,indices,U().INDEX,'Triangle indices'),refs:0};
    if(key)indexPool.set(key,topology);
  }
  topology.refs++;
  let skin=null;
  if(a.skinIndex){
    const step=packed?6:8;
    const raw=new Uint16Array(n*step),ids=packed?new Uint8Array(raw.buffer):raw;
    for(let j=0;j<n;j++)for(let k=0;k<4;k++){
      ids[(packed?12:8)*j+k]=a.skinIndex.array[j*4+k];
      raw[step*j+step-4+k]=Math.round(a.skinWeight.getComponent(j,k)*65535);
    }
    if(A){
      // Keep the fourth homogeneous component exactly one. Independent
      // unorm rounding can otherwise shift a root by a centimetre this
      // far from the world origin, even with a stationary skeleton.
      for(let p=step-4;p<raw.length;p+=step){
        let major=p;
        for(let k=1;k<4;k++)if(raw[p+k]>raw[major])major=p+k;
        raw[major]+=65535-raw[p]-raw[p+1]-raw[p+2]-raw[p+3];
      }
    }
    skin=gpuBuffer(d,raw,U().VERTEX,'Joints and weights');
  }
  return {buffer,topology,skin,packed,count:indices.length,format:indices.BYTES_PER_ELEMENT===2?'uint16':'uint32',
    bytes:buffer.size+(skin?.size||0),vertices:n,position:P,normal:N,index:g.index,
    version:P.version,normalVersion:N?.version,indexVersion:g.index?.version};
}
const CAPACITY=98304,DRAWS=4096,BONES=32768,IDLE_BYTES=64*1048576;
const V=new T.Vector3(),S=new T.Sphere(),I=new T.Matrix4(),M=new T.Matrix4(),J=new T.Matrix4();
function materialType(o){
  const a=o.geometry.attributes;
  if(o.name.endsWith(' · glow')||o.material.name==='Architecture · glow')return 11;
  if(o.material.name==='Architecture · gold')return 12;
  if(o.material.name==='Architecture · solid')return 13;
  if(a.wingAngles)return 10;
  if(o.material.userData?.rockMaps)return 9;
  if(a.pelage)return 14;
  if(a.treeInfo)return 2;
  if(a.arbBand)return 1;
  if(a.plantFlex||a.bladeRoot)return 4;
  if(a.herdMotion)return 6;
  if(a.lanternGlass)return 15;
  if(a.heat)return 7;
  if(o.parent?.name==='Wildlife routes')return 8;
  if(o.material.isMeshBasicMaterial)return 5;
  return 0;
}
export function sceneMeshes(device,globals,images,scene){
  const VERTEX=GPUShaderStage.VERTEX,COMPUTE=GPUShaderStage.COMPUTE;
  const alloc=(label,size,usage)=>device.createBuffer({label,size,usage:usage|U().STORAGE|U().COPY_DST});
  const instances=alloc('Instance transforms',CAPACITY*192,0);
  const bones=alloc('Skinned pose history',BONES*128,0);
  // Main, river and pond lists share one allocation. The other allocation
  // holds the three sun cascades.
  const idbuf=[3,3].map(n=>alloc('Compacted rendering order',n*CAPACITY*4,U().VERTEX));
  const commands=[3,3].map(n=>alloc('Indexed indirect draws',n*DRAWS*24,U().INDIRECT));
  const count=device.createBuffer({size:16,usage:U().UNIFORM|U().COPY_DST});
  const choose=device.createBindGroupLayout({entries:Array.from({length:6},(_,i)=>({binding:i,visibility:COMPUTE,buffer:{type:i===0?'read-only-storage':i===5?'uniform':'storage'}}))});
  const draw=device.createBindGroupLayout({entries:[0,1].map(i=>({binding:i,visibility:VERTEX,buffer:{type:'read-only-storage'}}))});
  const material=device.createBindGroupLayout({entries:Array.from({length:9},(_,i)=>({
    binding:i,visibility:GPUShaderStage.FRAGMENT|(i===8?VERTEX:0),...(i===8?{buffer:{type:'uniform'}}:i?{texture:{}}:{sampler:{}})
  }))});
  const select=device.createComputePipeline({label:'Cull instance spheres and generate commands',layout:device.createPipelineLayout({bindGroupLayouts:[globals,choose]}),
    compute:{module:device.createShaderModule({label:'Instance filter',code:cull})}});
  const box=buffer=>({buffer});
  const group=bind(device,choose,[instances,...commands,...idbuf,count].map(box));
  const data=bind(device,draw,[instances,bones].map(box));
  const module=device.createShaderModule({label:'Static, instanced and skinned geometry',code:materialWGSL});
  const layout=device.createPipelineLayout({bindGroupLayouts:[globals,draw,material]});
  const pipeline=(shadow,skinned,packed)=>device.createRenderPipeline({
    label:['Surface ','Masked depth ','Opaque depth '][shadow]+(skinned?'deform':'static'),layout,
    vertex:{module,constants:{sunPass:shadow!==0},entryPoint:skinned?'skinVS':'staticVS',buffers:packed?packedSkin:vertexBuffers.slice(0,skinned?3:2)},
    fragment:shadow===2?undefined:{module,entryPoint:shadow?'shadowFS':'colourFS',targets:shadow?[]:colourTargets},
    depthStencil:shadow?{...depthState,depthBias:-2,depthBiasSlopeScale:-1.5}:depthState
  });
  const pipelines=[0,1,2].map(shadow=>[pipeline(shadow,false,false),pipeline(shadow,true,true)]);
  const indexPool=new WeakMap();
  const materials=new WeakMap(),prior=new WeakMap(),cache=new Map(),frustum=new T.Frustum(),vp=new T.Matrix4();
  const actors=new Float32Array(CAPACITY*48),palette=new Float32Array(BONES*32);
  const indirect=new Uint32Array(DRAWS*6),calls=[];
  const stats={meshUploads:0,meshEvictions:0};
  const horizon=scene.children.find(o=>o.geometry?.attributes.treeInfo);
  const buildingSampler=device.createSampler({addressModeU:'repeat',addressModeV:'repeat',
    magFilter:'linear',minFilter:'linear',mipmapFilter:'linear',maxAnisotropy:8});
  function getMaterial(m){
    let set=materials.get(m);
    if(!set){
      const arbor=m.userData.arbor,rock=m.userData.rockMaps;
      const detail=m.userData.detailNormal;
      const normal=m.normalMap,scale=m.normalScale;
      const settings=new Float32Array([
        scale?.x??1,scale?.y??1,m.userData.detailScale??1,detail?m.userData.detailStrength:0,
        normal?.repeat.x??1,normal?.repeat.y??1,normal?.offset.x??0,normal?.offset.y??0,
        m.aoMap?m.aoMapIntensity:0,m.roughness??1,m.metalness??0,+!!(normal&&!rock&&!arbor),
        ...(arbor?.barkSize?.value.toArray()??[1,1,0,0]),
        arbor?.barkGain?.value??1.42,m.userData.paverDepth??0,m.userData.priory?1:m.userData.royalHall?2:0,0
      ]);
      const finish=gpuBuffer(device,settings,U().UNIFORM,'Surface finish');
      set=bind(device,material,[detail||arbor?.barkSize?buildingSampler:images.sampler,images.view(rock?.[2]||m.userData.fibreField||m.map),
        images.view(rock?.[3]||normal||(arbor?.barkColour?arbor.arbRelief?.value:arbor?.arborNormalMap?.value),images.flat),
        images.view(rock?.[8]||arbor?.barkColour?.value),images.view(arbor?.barkNormal?.value,images.flat),images.view(arbor?.arbMask?.value),
        images.view(detail,images.flat),images.view(arbor?.barkSurface?.value||m.aoMap||m.roughnessMap),{buffer:finish}]);
      materials.set(m,set);
    }
    return set;
  }
  let tick=0,used=0,joints=0;
  function drop(g){
    const b=cache.get(g);if(!b)return;
    const {topology}=b;
    let bytes=b.bytes;
    if(!--topology.refs){
      bytes+=topology.ib.size;topology.ib.destroy();
      if(topology.key)indexPool.delete(topology.key);
    }
    b.buffer.destroy();b.skin?.destroy();cache.delete(g);
    g.removeEventListener('dispose',dispose);
    return bytes;
  }
  function dispose(e){drop(e.target);}
  // A hidden caster can matter only if its shadow ray reaches the
  // camera frustum before descending below sea level.
  function canShade(sphere,key){
    let from=0,to=(sphere.center.y+sphere.radius+2)/Math.max(.01,key.y);
    for(const face of frustum.planes){
      const gap=face.distanceToPoint(sphere.center)+sphere.radius+1;
      const slope=face.normal.dot(key);
      if(slope>1e-6)to=Math.min(to,gap/slope);
      else if(slope< -1e-6)from=Math.max(from,gap/slope);
      else if(gap<0)return false;
      if(from>to)return false;
    }
    return true;
  }
  function update({camera,light,plane,sunVolume,mirrorVolume,pondViews}){
    scene.updateMatrixWorld(true);camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem,true);
    calls.length=used=joints=0;tick++;
    // The static horizon owns draw ID zero and a contiguous prefix even as
    // streaming rearranges other batches. Do not change traversal/draw order.
    const resident=horizon?.visible&&horizon.parent===scene&&horizon.material.visible&&
      horizon.geometry.drawRange.count>0?horizon.count:0;
    let slots=resident?1:0,firstWrite=resident;
    used=resident;
    scene.traverseVisible(o=>{
      if(!o.isMesh||!o.geometry?.attributes.position||!o.material||o.material.visible===false)return;
      const g=o.geometry,a=g.attributes,m=Array.isArray(o.material)?o.material[0]:o.material;
      if(a.bank||a.patchCell||a.bedDepth||a.rootSize||a.root||a.fromStem||a.foot||a.site||m.isShaderMaterial||
        o.name==='Wildlife contact shadows'||o.name==='Ripple'||o.name==='Tidal water'||g.type==='PlaneGeometry'&&g.attributes.position.count===37249)return;
      const n=o.isInstancedMesh?o.count:1;if(!n||g.drawRange.count===0||!a.position.count)return;
      const type=materialType(o),forest=type===1||type===2;
      if(!g.boundingSphere)g.computeBoundingSphere();
      const ball=g.boundingSphere;
      if(!o.isInstancedMesh&&!o.isSkinnedMesh&&o.frustumCulled){
        S.copy(ball).applyMatrix4(o.matrixWorld);S.radius+=2;
        // Casters behind the camera may shade a visible slope hundreds of
        // metres away. The GPU trims those batches per shadow footprint.
        if(!frustum.intersectsSphere(S)&&S.distanceToPoint(camera.position)>65&&
            !(o.castShadow&&sunVolume.intersectsSphere(S)&&canShade(S,light.key))){
          const high=S.center.y+S.radius+.012;
          if(plane<0||high<0||(!mirrorVolume.intersectsSphere(S)&&
              !pondViews.some(v=>v.pond&&high>=v.pond.level&&v.volume.intersectsSphere(S))))return;
        }
      }
      const fixed=o===horizon&&resident>0;
      const slot=fixed?0:slots++,start=fixed?0:used;
      if(start+n>CAPACITY||slot>=DRAWS)throw Error('Scene instance budget exceeded at '+o.name);
      if(!fixed)used+=n;
      let geo=cache.get(g);
      if(geo&&(geo.position!==a.position||geo.normal!==a.normal||geo.vertices!==a.position.count||
        geo.index!==g.index||geo.indexVersion!==g.index?.version)){drop(g);geo=null;}
      if(!geo){
        geo=uploadGeometry(device,g,o,indexPool);cache.set(g,geo);g.addEventListener('dispose',dispose);stats.meshUploads++;
      }else if(geo.version!==a.position.version||geo.normalVersion!==a.normal?.version){
        uploadGeometry(device,g,o,indexPool,geo);
      }
      geo.tick=geo.topology.tick=tick;
      const first=g.drawRange.start,amount=Math.min(g.drawRange.count,geo.count-first);
      const actor=prior.get(o)||{matrix:o.matrixWorld.clone()};
      if(!prior.has(o))prior.set(o,actor);
      let jointIndex=0;
      if(o.isSkinnedMesh){
        o.skeleton.update();
        const sk=o.skeleton,nb=sk.bones.length;
        jointIndex=joints;if(joints+nb>BONES)throw Error('Skeleton palette capacity exceeded');
        actor.pose??=new Float32Array(nb*16);
        for(let j=0;j<nb;j++){
          const base=joints++*32;
          J.fromArray(sk.boneMatrices,j*16).premultiply(o.bindMatrixInverse).multiply(o.bindMatrix);
          J.toArray(palette,base);
          if(actor.tick===tick-1)palette.set(actor.pose.subarray(j*16,j*16+16),base+16);
          else J.toArray(palette,base+16);
          J.toArray(actor.pose,j*16);
        }
      }
      const set=getMaterial(m),color=m.color;
      indirect.set([amount,0,first,0,0,start],slot*6);
      // Opaque walls and hulls can use hardware depth alone. Leaves,
      // cutouts and transitioning models still run the coverage shader.
      const opaque=!forest&&!m.alphaTest&&(!m.map||m.aoMap||m.userData.detailNormal||type===9);
      calls.push({geo,set,slot,offset:start*4,shadow:o.castShadow,opaque:!!opaque});
      const treeLevel=o.userData.arborLevel??0;
      if(fixed){
        const sources=[o.instanceMatrix,o.instanceMatrix.version,o.instanceColor,o.instanceColor?.version,
          a.treeInfo,a.treeInfo.version,color?.r,color?.g,color?.b,m.opacity,treeLevel,o.castShadow];
        if(actor.tick===tick-1&&actor.count===n&&actor.matrix.equals(o.matrixWorld)&&
          actor.sources&&sources.every((v,k)=>v===actor.sources[k])){
          actor.tick=tick;return;
        }
        actor.sources=sources;firstWrite=0;
      }
      const motion=o.isInstancedMesh&&!forest&&!a.herdMotion&&n<2800;
      if(motion&&(!actor.array||actor.array.length<n*16))actor.array=new Float32Array(o.instanceMatrix.array.length);
      if(a.wingAngles)actor.flap??=new Float32Array(a.wingAngles.array.length);
      if(a.herdMotion&&joints+n>BONES)throw Error('Herd pose capacity exceeded');
      for(let i=0;i<n;i++){
        if(o.isInstancedMesh){o.getMatrixAt(i,I);M.multiplyMatrices(o.matrixWorld,I);}
        else M.copy(o.matrixWorld);
        const at=(start+i)*48;
        M.toArray(actors,at);
        // Streaming reorders the compact herd batches. History follows
        // the animal's identity so a slot swap cannot produce a long streak.
        const member=a.herdMotion&&o.userData.members[i];
        const priorFrame=member&&prior.get(member);
        const continuous=priorFrame?.tick===tick-1;
        if(member){
          (continuous?priorFrame.matrix:M).toArray(actors,at+16);
        }else if(motion&&actor.tick===tick-1&&i<actor.count)actors.set(actor.array.subarray(i*16,i*16+16),at+16);
        else (o.isInstancedMesh||actor.tick!==tick-1?M:actor.matrix).toArray(actors,at+16);
        if(motion)M.toArray(actor.array,i*16);
        const c=o.instanceColor||a.herdColor;
        actors[at+32]=(color?.r??1)*(c?c.getX(i):1);
        actors[at+33]=(color?.g??1)*(c?c.getY(i):1);
        actors[at+34]=(color?.b??1)*(c?c.getZ(i):1);
        actors[at+35]=m.opacity??1;
        actors[at+36]=type;actors[at+37]=forest?treeLevel:jointIndex;
        actors[at+38]=slot;actors[at+39]=+!!o.castShadow;
        if(forest){
          V.set(0,.5,0).applyMatrix4(M);actors[at+43]=M.getMaxScaleOnAxis()*.93;
        }else{
          V.copy(ball.center).applyMatrix4(M);actors[at+43]=ball.radius*M.getMaxScaleOnAxis()+(o.isSkinnedMesh?1.3:.12);
        }
        V.toArray(actors,at+40);
        const p=a.treeInfo||a.arbBand||a.herdMotion||a.wingAngles;
        actors[at+44]=p?.getX(i)||0;actors[at+45]=p?.getY(i)||0;
        actors[at+46]=p?.itemSize>=3?p.getZ(i):0;actors[at+47]=p?.itemSize===4?p.getW(i):0;
        if(member){
          const prev=priorFrame||{matrix:new T.Matrix4(),pose:new Float32Array(4)};
          if(!priorFrame)prior.set(member,prev);
          actors[at+35]=c.getW(i);
          actors[at+37]=joints;
          const current=actors.subarray(at+44,at+48);
          palette.set(continuous?prev.pose:current,joints++*32+16);
          prev.matrix.copy(M);prev.pose.set(current);prev.tick=tick;
        }
        if(a.wingAngles){
          for(let j=0;j<2;j++){
            actors[at+46+j]=actor.tick===tick-1&&i<actor.count?actor.flap[i*2+j]:actors[at+44+j];
            actor.flap[i*2+j]=actors[at+44+j];
          }
        }
      }
      actor.matrix.copy(o.matrixWorld);actor.tick=tick;actor.count=n;
    });
    let bytes=0,idle=0;
    for(const [g,b] of cache){
      if(tick-b.tick>180){drop(g);stats.meshEvictions++;continue;}
      bytes+=b.bytes;
      if(b.tick!==tick)idle+=b.bytes;
      const t=b.topology;
      if(t.accounted!==tick){
        t.accounted=tick;bytes+=t.ib.size;
        if(t.tick!==tick)idle+=t.ib.size;
      }
    }
    // Never constrain the active frame, including off-screen shadow casters.
    if(idle>IDLE_BYTES){
      const cold=[...cache].filter(([,b])=>b.tick!==tick).sort((a,b)=>a[1].tick-b[1].tick);
      for(const [g,b] of cold){
        const released=drop(g);stats.meshEvictions++;bytes-=released;idle-=released;
        if(idle<=IDLE_BYTES)break;
      }
    }
    device.queue.writeBuffer(count,0,new Uint32Array([used,CAPACITY,DRAWS,0]));
    if(used>firstWrite)device.queue.writeBuffer(instances,firstWrite*192,actors,firstWrite*48,(used-firstWrite)*48);
    if(joints)device.queue.writeBuffer(bones,0,palette,0,joints*32);
    device.queue.writeBuffer(commands[0],0,indirect,0,slots*6);
    if(plane>=0)device.queue.writeBuffer(commands[0],DRAWS*24,indirect,0,slots*6);
    if(pondViews.some(v=>v.pond))device.queue.writeBuffer(commands[0],DRAWS*48,indirect,0,slots*6);
    for(let i=0;i<3;i++)device.queue.writeBuffer(commands[1],i*DRAWS*24,indirect,0,slots*6);
    Object.assign(stats,{batches:calls.length,instances:used,joints,meshMB:bytes/1048576,
      idleMeshMB:idle/1048576,uploadedInstanceBytes:(used-firstWrite)*192});
  }
  function render(pass,shadow,layer=0){
    let last=null,texture=null;
    pass.setBindGroup(1,data);
    for(let i=0;i<calls.length;i++){
      const {geo,set,slot,offset,shadow:casts,opaque}=calls[i];
      if(shadow&&!casts)continue;
      const mode=shadow&&opaque?2:shadow;
      const p=pipelines[mode][geo.skin?(geo.packed?1:2):0]??=pipeline(mode,true,false);
      if(last!==p){pass.setPipeline(p);last=p;}
      if(set!==texture){pass.setBindGroup(2,set);texture=set;}
      pass.setVertexBuffer(0,geo.buffer);
      pass.setVertexBuffer(1,idbuf[shadow],offset+layer*CAPACITY*4);
      if(geo.skin)pass.setVertexBuffer(2,geo.skin);
      pass.setIndexBuffer(geo.topology.ib,geo.format);
      pass.drawIndexedIndirect(commands[shadow],(layer*DRAWS+slot)*24);
    }
  }
  return {update,stats,compute(pass){pass.setPipeline(select);pass.setBindGroup(1,group);pass.dispatchWorkgroups(Math.ceil(used/64));},
    shadow:(pass,layer)=>render(pass,1,layer),draw:pass=>render(pass,0),reflect:(pass,layer=0)=>render(pass,0,1+layer)};
}
