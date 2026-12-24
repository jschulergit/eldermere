import {flowers,grasses} from './pasturePlants.js';
const firstVisitor=10+flowers.length;
// GPU generated instancing. The world lattice is indexed in metres, not
// camera space. Cells leaving and re-entering the view regrow identically.
export const germination=`
struct MeadowAtlas {
  // x = first instance in the corresponding stream, y = capacity
  batches:array<vec4u,${firstVisitor+3}>,
  // xy = first workgroup, number across. zw = density and nominal reach
  lattice:array<vec4f,8>,
  // x = start of reduction, y = width multiplier, z = retained fraction
  fades:array<vec4f,8>,
  // botanical dimensions, then colour/seed shape for each grass
  grasses:array<vec4f,${grasses.length}>,
  florets:array<vec4f,${flowers.length}>,
  // Two vec4s per nearby colony, with world-space identity and habit
  sources:array<vec4f>
}
struct MeadowFrame {
  origins:vec4f,
  focus:vec4f,
  lastFocus:vec4f,
  count:vec4u,
  loads:array<vec4f,256>
}
struct MeadowDraw {
  indices:u32,
  instances:atomic<u32>,
  first:u32,
  vertex:i32,
  initial:u32
}
// 48 bytes per surviving root. The last six 16-bit pairs and two unorm
// words are read directly as vertex attributes in all render passes.
struct MeadowRoot {
  root:vec4f,
  shape:vec4u,
  air:vec4u
}
struct MeadowFlower {
  root:vec4f,
  tip:vec4f,
  prior:vec4f
}
struct MeadowFlight {
  a:vec4f,
  b:vec4f,
  oldA:vec4f,
  oldB:vec4f,
  p:vec4f,
  q:vec4f,
  schedule:vec4f
}
@group(1) @binding(0) var<storage,read> meadow:MeadowAtlas;
@group(1) @binding(1) var<uniform> season:MeadowFrame;
@group(1) @binding(2) var meadowLand:texture_2d<u32>;
@group(1) @binding(3) var habitats:texture_2d<f32>;
@group(1) @binding(4) var habitatFilter:sampler;
@group(1) @binding(5) var<storage,read_write> prints:array<vec4f>;
@group(1) @binding(6) var<storage,read> priorPrints:array<vec4f>;
@group(1) @binding(7) var<storage,read_write> meadowDraws:array<MeadowDraw>;
@group(1) @binding(8) var<storage,read_write> pasture:array<MeadowRoot>;
@group(1) @binding(9) var<storage,read_write> nectar:array<MeadowFlower>;
@group(1) @binding(10) var<storage,read_write> meadowVisits:array<MeadowFlight>;
@group(1) @binding(11) var meadowSeepage:texture_2d<f32>;


fn meadowHash(raw:u32)->u32{
  var x=raw;
  x=(x^(x>>16u))*0x7feb352du;
  x=(x^(x>>15u))*0x846ca68bu;
  return x^(x>>16u);
}
fn meadowRoll(seed:u32)->f32{
  return f32(meadowHash(seed)&0xffffffu)/16777216.;
}
fn meadowSeed(site:vec2i,k:u32)->u32{
  return meadowHash((u32(site.x)*76875917u) ^ (u32(site.y)*7152391u) ^ ((k+1u)*713733u));
}

// Double-buffering the rolling pressure surface also gives us the exact
// previous pose when a hoof lands or when the field scrolls by four metres.
@compute @workgroup_size(8,8)
fn tendMeadow(@builtin(global_invocation_id) id:vec3u){
  let k=id.x+320u*id.y;
  if(k<${firstVisitor+3}u){atomicStore(&meadowDraws[k].instances,0u);}
  if(k<4096u){nectar[k].root=vec4f(0.);}
  let old=vec2i(id.xy)+vec2i(round((season.origins.xy-season.origins.zw)*5.));
  let rawDt=g.eye.w-g.lastEye.w;
  var wear=0.;
  if(all(old>=vec2i(0))&&all(old<vec2i(320))&&rawDt>=0.){
    wear=max(0.,priorPrints[old.x+320*old.y].w*(1.-.024*rawDt)-rawDt*.008);
  }
  let p=season.origins.xy+(vec2f(id.xy)+.5)*.2;
  var footprint=vec3f(0.);
  for(var j=0u;j<season.count.x;j++){
    let mark=season.loads[j*2u];
    let offset=p-mark.xy;
    if(any(abs(offset)>=vec2f(mark.z))){continue;}
    let delta=offset/mark.z;
    let falloff=smoothstep(0.,1.,1.-dot(delta,delta));
    let impulse=falloff*mark.w;
    let detail=season.loads[j*2u+1u];
    if(impulse>footprint.z){
      footprint=vec3f((delta*1.76+detail.xy)*impulse,impulse);
    }
    wear=max(wear,falloff*detail.z);
  }
  prints[k]=vec4f(footprint,wear);
}
fn meadowPress(p:vec2f,prior:bool)->vec4f{
  let ij=(p-select(season.origins.xy,season.origins.zw,prior))*5.-.5;
  if(any(ij<vec2f(0.))||any(ij>=vec2f(319.))){return vec4f(0.);}
  let k=u32(ij.x)+320u*u32(ij.y);
  let t=fract(ij);
  if(prior){
    return mix(mix(priorPrints[k],priorPrints[k+1u],t.x),
               mix(priorPrints[k+320u],priorPrints[k+321u],t.x),t.y);
  }
  return mix(mix(prints[k],prints[k+1u],t.x),
             mix(prints[k+320u],prints[k+321u],t.x),t.y);
}
fn meadowWind(p:vec3f,t:f32)->vec2f{
  let heading=vec2f(.935,.355);
  let across=vec2f(-.355,.935);
  let along=dot(p.xz,heading);
  let side=dot(p.xz,across);
  let front=along-6.7*t+.36*p.y;
  let curve=1.05*sin(side*.103+front*.039+t*.13);
  // Follow the same wind front as the canopy, with smaller eddies moving
  // through gaps below the trees.
  let wave=sin(dot(p.xz,vec2f(.178,.062))-.98*t+sin(dot(p.xz,vec2f(.031,-.103))+t*.17));
  let pulse=.78*wave+.22*sin(front*.325-.67*curve+1.57);
  let gust=smoothstep(-.42,.7,pulse);
  let riffle=sin(along*1.97-side*.79-t*6.4+.48*p.y);
  let ripple=sin(side*.46+front*.59+curve);
  let power=.14+gust*.95+.13*ripple+(.055+gust*.076)*riffle;
  let eddy=sin(p.x*9.17-p.z*12.3-t*6.6);
  return .29*(heading*power+across*(.09*ripple+.088*curve+.069*riffle))
             +vec2f(-.046,.057)*eddy*(.26+.65*power);
}

// The fade is anchored to each stem, independent of draw order. Proximity
// to the lens only crops tall plants if the lens is actually among them.
fn meadowBend(root:vec4f,eye:vec4f,focus:vec4f,lod:vec2f,prior:bool)->vec4f{
  let offset=eye.xyz-root.xyz;
  let gap=length(vec3f(offset.x,max(0.,offset.y-root.w*1.17),offset.z));
  let fade=(1.-smoothstep(lod.x,lod.y,length(offset)))*smoothstep(.38,1.06+.3*root.w,gap);
  var hit=vec4f(0.);
  if(all(abs(offset.xz)<vec2f(37.))){hit=meadowPress(root.xz,prior);}
  var crush=max(.86*hit.z,.97*hit.w);
  var push=hit.xy*.69+vec2f(.17,.12)*hit.w;
  if(focus.w>0.){
    let path=focus.xz-eye.xz;
    let t=clamp(-dot(offset.xz,path)/max(dot(path,path),.00001),0.,1.);
    let side=-offset.xz-path*t;
    let radius=.24+.53*t;
    let clearance=mix(eye.y,focus.y,t)-root.y;
    let tall=1.-smoothstep(.28,.99,clearance/max(.08,root.w));
    let mask=focus.w*tall*(1.-smoothstep(radius,radius+.68,length(side)));
    push+=side*(mask*.51);
    crush=max(crush,.965*mask);
  }
  return vec4f(push,crush,fade);
}
fn meadowTop(root:vec4f,turn:vec2f,bend:vec4f,wind:vec2f,offset:f32)->vec4f{
  let arm=vec2f(turn.x*.105-turn.y*.051,turn.y*.105+turn.x*.051);
  let tip=arm+bend.xy*.92+wind*(.8464*root.w);
  let h=(.92+offset-.474*dot(wind,wind)*root.w)*(1.-bend.z);
  return vec4f(root.xyz+root.w*bend.w*vec3f(tip.x,h,tip.y),1.);
}

fn meadowOpen(pos:vec3f,r:f32)->bool{
  let clip=g.vp*vec4f(pos,1.);
  if(clip.w< -r){return false;}
  let v=vec2f(length(vec3f(g.vp[0].x,g.vp[1].x,g.vp[2].x)),
              length(vec3f(g.vp[0].y,g.vp[1].y,g.vp[2].y)));
  if(any(abs(clip.xy)>vec2f(clip.w)+r*sqrt(vec2f(1.)+v*v))){return false;}
  return g.size.z<.5||!occluded(pos,r);
}
fn meadowSlot(group:u32)->u32{
  let slot=atomicAdd(&meadowDraws[group].instances,1u);
  let cap=meadow.batches[group].y;
  if(slot>=cap){
    atomicMin(&meadowDraws[group].instances,cap);
    return 0xffffffffu;
  }
  return meadow.batches[group].x+slot;
}

// Species groups use the same recipes and joint distributions as the
// fine WebGL plants. Random selectors are keyed to absolute lattice sites.
const dryGrass=array<u32,16>(0,1,3,4,5,6,7,8,10,12,13,14,15,16,18,19);
const shadeGrass=array<u32,5>(9,17,21,22,23);
const marshGrass=array<u32,6>(1,4,7,11,13,20);
const mixedGrass=array<u32,13>(2,3,5,6,8,10,12,13,14,15,16,18,19);
const pondFlowers=array<u32,18>(0,0,1,1,2,3,4,5,5,5,6,8,10,11,14,17,24,27);
const wetFlowers=array<u32,11>(0,1,2,7,11,22,23,24,25,26,27);
const woodFlowers=array<u32,9>(1,6,9,20,21,27,28,29,31);
const chalkFlowers=array<u32,29>(0,1,2,0,0,3,4,5,5,6,7,8,8,9,10,11,12,13,14,15,16,17,18,19,27,28,29,30,31);

fn meadowGrass(x:f32,eco:vec4f,tint:f32)->u32{
  if(eco.x>.68||eco.z>.52){return marshGrass[u32(x*6.)];}
  if(eco.y<.42){return shadeGrass[u32(x*5.)];}
  if(tint>.57){return dryGrass[u32(x*16.)];}
  return mixedGrass[u32(x*13.)];
}
fn meadowFlower(x:f32,eco:vec4f,pond:bool)->u32{
  if(pond){return pondFlowers[u32(x*18.)];}
  if(eco.x>.65){return wetFlowers[u32(x*11.)];}
  if(eco.y<.49){return woodFlowers[u32(x*9.)];}
  return chalkFlowers[u32(x*29.)];
}
fn nectarIndex(site:vec2i)->u32{
  return (u32(site.x)&63u)+((u32(site.y)&63u)<<6u);
}

@compute @workgroup_size(8,8)
fn growMeadow(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_id) lane:vec3u){
  var band=0u;
  let planted=group.x>=season.count.y;
  var source=vec4f(0.);
  var crop=vec4f(0.);
  var xz=vec2f(0.);
  var site=vec2i(0);
  var seed=0u;
  if(planted){
    let n=group.x-season.count.y;
    let i=lane.x+lane.y*8u;
    source=meadow.sources[2u*n];
    crop=meadow.sources[2u*n+1u];
    if(i>=u32(crop.y)){return;}
    seed=meadowHash(u32(crop.z)*171733u+i);
    band=select(7u,6u,crop.x<0.);
    if(crop.w<.5&&meadowRoll(seed+99u)>meadow.fades[band].w){return;}
    let a=f32(i)*2.4+meadowRoll(seed);
    let r=source.z*sqrt((f32(i)+meadowRoll(seed+1u))/crop.y);
    xz=source.xy+vec2f(cos(a),sin(a))*r;
  }else{
    for(var j=1u;j<8u;j++){
      if(group.x>=u32(meadow.lattice[j].x)){band=j;}
    }
    let lattice=meadow.lattice[band];
    let block=group.x-u32(lattice.x);
    let n=u32(lattice.y);
    let cell=vec2u(block%n,block/n);
    site=vec2i(floor(g.eye.xz*lattice.z))+vec2i(cell*8u+lane.xy)-vec2i(i32(n*4u));
    seed=meadowSeed(site,band);
    if(meadowRoll(seed+99u)>meadow.fades[band].z){return;}
    xz=(vec2f(site)+vec2f(meadowRoll(seed),meadowRoll(seed+1u)))/lattice.z;
  }
  if(any(abs(xz)>=vec2f(1279.98))){return;}
  let flower=band==7u;
  let ear=band==6u;
  let fade=meadow.fades[band];
  let lattice=meadow.lattice[band];
  let flatDistance=distance(xz,g.eye.xz);
  if(flatDistance>lattice.w*1.05){return;}
  let ground=textureLoad(meadowLand,vec2i(xz*.8+1024.5),0);
  if(ground.x<5u||((flower||ear)&&(ground.y&1u)!=0u)){return;}
  let surface=soilHeight(xz);
  if(surface<.35||surface>180.){return;}
  let groundY=surface-select(.036,.009,band==5u);
  let pos=vec3f(xz.x,groundY,xz.y);
  let d=distance(pos,g.eye.xyz);
  let angle=meadowRoll(seed+2u)*6.2831853;
  let rotation=vec2f(cos(angle),sin(angle));
  let limits=vec2f(fade.x,lattice.w)/(1.+.043*rotation.x);
  if(d>=limits.y){return;}
  let feed=flower&&!planted&&flatDistance<22.;
  let visible=meadowOpen(pos+vec3f(0.,.40,0.),select(.86,1.19,band>=6u));
  if(!visible&&!feed){return;}

  var ecology=textureSampleLevel(habitats,habitatFilter,(xz*.2+256.5)/513.,0.);
  let field=textureSampleLevel(meadowSeepage,habitatFilter,(xz*.4+512.5)/1025.,0.).xy;
  ecology.x=max(ecology.x,.94*field.x);
  ecology.z=max(ecology.z,field.x);
  let tint=f32(ground.y>>1u)/127.;
  let x=xz.x;
  let z=xz.y;
  let open=smoothstep(.24,.74,ecology.y);
  let pond=1.-smoothstep(30.,74.,distance(xz,vec2f(-200.,810.)));
  let island=sin(x*.192+z*.301+sin(x*.347)*1.2)+.81*cos(z*.344-x*.152);
  let drift=sin(x*.921+z*.38+island*1.6)+.91*cos(x*.561-z*.806)+.61*sin(x*2.1-z*1.52);
  let low=smoothstep(-2.25,-.38,drift+.74*island);
  let growth=max(pond,smoothstep(.26,.72,ecology.y)*(.68+.32*low));
  let canopy=clamp((.43+.64*open+.19*growth)*(1.-.76*ecology.w-.54*clamp(surface/150.,0.,1.)),0.,1.);
  let density=min(1.,f32(ground.x)*(1.30/255.))*canopy*(.51+.57*low);
  let graze=field.y*(1.-pond);
  let bite=max(graze,pond*(1.-smoothstep(.73,3.52,length((xz+vec2f(197.2,-814.41))*vec2f(.91,.72)))));
  if(!planted){
    let gate=meadowRoll(seed+3u);
    if(flower){
      let cluster=sin(x*.69-z*.85+1.17*island)+cos(z*1.26+x*.63)+.82*sin(x*2.37+z*2.43);
      if(cluster<.79+meadowRoll(seed+4u)*.84||gate>density*.89){return;}
    }else if(ear){
      if(gate>density*.79*smoothstep(-.62,1.3,drift+.31*island)){return;}
      if(bite>.48&&meadowRoll(seed+4u)<.91){return;}
    }else if(gate>density){return;}
  }
  var kind=band;
  var height=1.;
  var dry=.5;
  var value=.85+.33*meadowRoll(seed+5u)+.047*island;
  var width=1.;
  var arch=1.;
  if(planted){
    if(ground.x<44u||(crop.w<.5&&graze>.8)){return;}
    if(ear){
      let i=lane.x+8u*lane.y;
      kind=select(6u,7u,i%4u==0u);
      dry=select(1.14,.96,i%3u==0u);
      height=source.w*(.81+meadowRoll(seed+3u)*.24);
      value=.87;
      if(crop.w<.5){
        kind=6u+u32(-crop.x-2.);
        dry=clamp(.96+.22*meadowRoll(seed+5u)-.59*ecology.x,.28,1.12);
        value=.89+.19*meadowRoll(seed+6u);
      }
    }else{
      kind=10u+u32(crop.x);
      height=source.w*(.76+meadowRoll(seed+3u)*.39);
      value=select(.87+.24*meadowRoll(seed+6u),.96,crop.w>.5);
    }
  }else if(flower){
    let r=.5+.186*sin(.486*x+.35*z)+.21*cos(.671*z-.89*x)+.096*sin(x*1.74+2.3*z);
    let mixSeed=select(r+.049*meadowRoll(seed+6u),meadowRoll(seed+7u),meadowRoll(seed+8u)<.16);
    var species=meadowFlower(clamp(mixSeed,0.,.9999),ecology,pond>.51&&meadowRoll(seed+9u)>.09);
    // Some regional blooms also join the nectar lattice, where their
    // wind-deformed tops are available to butterflies and bees.
    if(pond<.2&&meadowRoll(seed+12u)<.21){
      if(surface<11.&&ecology.z>.53&&field.x<.1&&length(xz)>530.){species=35u;}
      else if(ecology.x>.69){species=34u;}
      else if(ecology.y<.46){species=33u;}
      else if(tint>.49||ecology.x<.29){species=32u;}
    }
    height=meadow.florets[species].x*(.72+.32*meadowRoll(seed+10u))*(1.-.42*bite);
    value=.89+meadowRoll(seed+11u)*.21;
    kind=10u+species;
  }else{
    let da=sin(x*.621-z*.455+1.2*island)*.19;
    let variety=clamp(.49+.108*island+da+.055*drift+(meadowRoll(seed+6u)-.5)*.33,0.,.9999);
    let species=meadowGrass(variety,ecology,tint);
    let form=meadow.grasses[species];
    let ridge=.5+.24*sin(.83*x+.61*z+.7*drift)+.25*cos(.57*x-.62*z-.37*island);
    height=form.x*(.74+.43*meadowRoll(seed+7u))*(.51+.41*low)*(.80+.2*canopy)*(.57+.51*ridge)*(1.-.36*bite);
    let brome=.38*sin(.79*x+.413*z+.85*cos(x*.5-z*.61))+.32*sin(z*1.11-.43*x)+.21*sin(x*1.48+.71*z);
    let maturity=fract(form.w*.25)*4.;
    dry=clamp(.49*maturity+.36*tint+.34*(.46-ecology.x)+.11*island+.081*drift+(meadowRoll(seed+8u)-.5)*.27,0.,1.);
    dry=clamp(dry+growth*.155+.48*brome-.154*growth*smoothstep(.33,.75,cos(x*1.2-z*.62))-.2*graze,0.,1.);
    if(ear){
      kind=6u+u32(form.w*.25);
      height=min(1.07,.29+.91*height);
    }else{
      if(band==5u){dry=.86+.14*meadowRoll(seed+9u);value*=.74;}
      width=form.y*fade.y*(1.+min(d,92.)*.031)/6.;
      if(lattice.w>40.){width*=mix(6.5/fade.x,1.,smoothstep(2.,fade.x*.48,d));}
      arch=form.z;
    }
  }
  let root=vec4f(pos,height);
  let wind=meadowWind(pos,g.eye.w);
  let oldWind=meadowWind(pos,g.lastEye.w);
  let bend=meadowBend(root,g.eye,season.focus,limits,false);
  let prior=select(bend,meadowBend(root,g.lastEye,season.lastFocus,limits,true),season.count.z!=0u);
  if(feed){
    let offset=meadow.florets[kind-10u].y;
    nectar[nectarIndex(site)]=MeadowFlower(root,meadowTop(root,rotation,bend,wind,offset),
                                              meadowTop(root,rotation,prior,oldWind,offset));
  }
  if(!visible||bend.w<=.0001){return;}
  let slot=meadowSlot(kind);
  if(slot==0xffffffffu){return;}
  let tag=select(select(0.,.5,ear),1.,flower);
  pasture[slot]=MeadowRoot(root,
    vec4u(pack2x16float(rotation),pack2x16float(vec2f(dry,value)),
      pack2x16float(vec2f(arch,width)),pack2x16float(vec2f(bend.w,prior.w))),
    vec4u(pack2x16float(wind),pack2x16float(oldWind),
      pack4x8unorm(vec4f(.5+.5*bend.xy,bend.z,tag)),
      pack4x8unorm(vec4f(.5+.5*prior.xy,prior.z,ecology.x))));
}

// Routes are keyed to the botanical lattice, not the order of atomic
// compaction. Bees, butterflies and silk stay on the same moving stems.
@compute @workgroup_size(8,8)
fn gatherNectar(@builtin(global_invocation_id) id:vec3u){
  let area=vec2i(floor(g.eye.xz*meadow.lattice[7].z/8.))+vec2i(id.xy)-vec2i(4);
  let web=id.z==3u;
  let kind=select(min(id.z,1u),2u,web);
  let seed=meadowSeed(area,id.z+19u);
  if(meadowRoll(seed)>select(.79,.55,kind==0u)){return;}
  var a:MeadowFlower;
  var b:MeadowFlower;
  for(var j=0u;j<36u;j++){
    let h=meadowHash(seed+1u+j);
    let q=area*8+vec2i(i32(h&7u),i32((h>>4u)&7u));
    let blossom=nectar[nectarIndex(q)];
    if(blossom.root.w<.001){continue;}
    let d=distance(g.eye.xyz,blossom.root.xyz);
    if(d>select(15.,6.4,web)){continue;}
    if(web&&blossom.root.w<.55){continue;}
    if(a.root.w<=0.){a=blossom;continue;}
    let separation=distance(a.root.xz,blossom.root.xz);
    if(separation>.25&&separation<select(3.25,.86,web)){b=blossom;break;}
  }
  if(b.root.w<=0.){return;}
  let slot=meadowSlot(${firstVisitor}u+kind);
  if(slot==0xffffffffu){return;}
  meadowVisits[slot]=MeadowFlight(a.tip,b.tip,a.prior,b.prior,a.root,b.root,
    vec4f(.082+.097*meadowRoll(seed+45u),meadowRoll(seed+51u),f32(kind),1.-g.sun.w));
}
`;
