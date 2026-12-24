import {flowers,stream} from './pasturePlants.js';

const {min,max,cos,sin,abs,floor,ceil,imul,PI}=Math;
const span=8;
// One shorter, nested set of stems per preset. Camera position controls
// which seed parcels are resident, never the identity of a plant.
export const meadowReach=[.45,.63,.81,1];
export const seedRetention=[.35,.56,.81,1];
const perTile=8;
export const seedRadius=6; // ±48 m covers 44 m * 1.045 fade + spread

// Introduced seed sources around the low, grazed hollow at Deer Pond.
// Grass and insects treat these as ordinary flowers even after a revisit.
const pond=[
  [-196.26,815.18,6,4,.752,.235],[-196.62,815.63,5,2,.678,.156],
  [-196.08,814.63,24,3,.762,.193],[-196.79,814.76,2,2,.607,.19],
  [-195.08,814.8,5,5,.83,.31],[-194.44,814.34,24,4,1.04,.43],
  [-194.73,813.66,0,4,.88,.29],[-195.29,812.51,1,7,.9,.58],
  [-195.93,811.95,2,7,.86,.63],[-196.34,813.14,17,6,.79,.58],
  [-199.16,813.77,3,7,.74,.52],[-199.68,814.32,27,4,.6,.4],
  [-199.65,810.6,0,12,1.05,.7],[-199.28,810.36,1,9,.89,.75],
  [-201.28,809.43,0,14,.91,.93],[-195.47,810.34,14,6,.86,.71],
  [-193.29,812.07,1,7,.94,.62],[-192.06,810.52,5,8,.89,.62],
  [-201.69,812.24,11,9,.75,.81],[-199.3,815.67,7,4,.64,.53]
];
const woodrush=[
  [-199.85,814.08,.48,23,.97],[-198.9,815.57,.41,9,.65],
  [-199.4,811.5,.69,22,1.04],[-200.7,809.69,.79,38,1.07],
  [-195.3,811.88,.43,14,1],[-194.32,810.7,.53,14,.98],
  [-195.12,814.04,.42,11,.82],[-194.34,814.47,.61,14,.92]
];

// Preserve the WebGPU showcase's original 24 seed IDs. The four extra
// close flowers from the compatibility path share the stream after them.
const hand=[...pond.slice(4),...woodrush.map(([x,z,r,n,h])=>[x,z,-1,n,h,r]),...pond.slice(0,4)];
export const maxParcels=(2*seedRadius+1)**2*perTile+hand.length;

// Families of companion plants share the same stretch of hillside. Every
// family has a dominant species, smaller companions and a seed-head habit.
// Negative IDs below -1 are the four ear shapes, -1 is the old woodrush.
const shore=[[35,35,0,-2],[35,28,14,-4]];
const shade=[[33,9,27,-3],[29,20,33,-2],[21,6,28,-3]];
const wet=[[34,23,7,-2],[24,22,23,-4],[34,25,26,-2]];
const ridge=[[28,31,30,-2],[29,0,11,-3],[6,17,28,-4]];
const open=[[3,0,6,-3],[10,14,32,-5],[5,1,11,-2],[17,19,16,-4],[0,3,5,-3]];
const dry=[[32,3,10,-5],[15,0,32,-3],[11,27,17,-4]];
const pasture=[[18,3,27,-2],[16,0,17,-4],[5,1,18,-3]];

// A 2 MiB field aligned to the 2.5 m navigation grid. Inland ponds are
// excavated after the landscape sun/moisture survey, so their newly damp
// banks need a second pass. Permanent grazing is distinct from the moving
// hoof / muzzle pressure which the short-lived track map handles.
function grazingField(land,habitat){
  const n=1025,data=new Uint8Array(n*n*2);
  function stamp(x,z,r,channel,power){
    const u=x*.4+512,v=z*.4+512,R=r*.4;
    for(let j=max(0,ceil(v-R));j<=min(n-1,floor(v+R));j++)
    for(let i=max(0,ceil(u-R));i<=min(n-1,floor(u+R));i++){
      const a=max(0,1-((i-u)**2+(j-v)**2)/(R*R));
      const k=2*(i+n*j)+channel;
      data[k]=max(data[k],255*power*a*a*(3-2*a));
    }
  }
  for(const p of land.ponds||[]){
    for(let j=0;j<p.edge.length;j+=6){
      const q=p.edge[j];
      stamp(q.x,q.z,8.7,0,1);
    }
    for(const q of p.drinks)stamp(q.x,q.z,3.7,1,.98);
  }
  for(const field of habitat?.fields||[]){
    for(const q of field.grazing)stamp(q.x,q.z,2.8+(q.id%9)*.18,1,.69+.26*(q.id%5)/4);
  }
  for(const q of habitat?.foods||[])stamp(q.x,q.z,q.kind==='wallow'?3.8:2.9,1,1);
  function blend(k,s,t){
    const a=data[k]+s*(data[k+2]-data[k]),b=data[k+2*n]+s*(data[k+2*n+2]-data[k+2*n]);
    return (a+t*(b-a))/255;
  }
  function sample(x,z,out){
    const u=x*.4+512,v=z*.4+512,i=floor(u),j=floor(v);
    const p=2*(i+n*j),s=u-i,t=v-j;
    out.damp=blend(p,s,t);
    out.bite=blend(p+1,s,t);
    out.moisture=max(out.moisture,out.damp*.94);
    out.water=max(out.water,out.damp);
    return out;
  }
  return {n,data,sample};
}

export function meadowDrifts(land,ecology,woodland){
  const field=grazingField(land,woodland.habitat),site={},cache=new Map();
  function colonies(i,j){
    const list=[];
    if(abs(i*span+200)<18&&abs(j*span-813)<18){
      for(const [id,[x,z,kind,n,h,r]] of hand.entries()){
        if(floor(x/span)===i&&floor(z/span)===j)list.push([x,z,r,h,kind,n,id,1]);
      }
    }
    if(abs(i*span+200)<15&&abs(j*span-813)<15)return list;
    const rng=stream(imul(i,76875917)^imul(j,7152391)^0x5b24ed);
    for(let k=0;k<perTile;k++){
      let x=(i+rng())*span,z=(j+rng())*span;
      // Alternate independent clumps and smaller neighbours. Leave the
      // outermost half-metre irregular rather than clamping to tile edges.
      const companion=k%2===1&&list.length>0&&rng()<.67;
      if(companion){
        const [u,v,r]=list[list.length-1],a=2*PI*rng(),d=r*(.8+1.43*rng());
        const cx=u+d*cos(a),cz=v+d*sin(a);
        if(floor(cx/span)===i&&floor(cz/span)===j){x=cx;z=cz;}
      }
      if(abs(x)>1278||abs(z)>1278||land.trailAt(x,z)>.055)continue;
      const s=(woodland.surfaceAt||land.surfaceAt)(x,z);
      if(!s||s.grass<.26||s.y<.46||s.y>144)continue;
      // The mill's cultivated wheat strips are not wildflower meadows.
      if(s.tint>.74&&x>114&&x<306&&z> -139&&z<26)continue;
      const {sun,slope,altitude,water,moisture,damp,bite}=field.sample(x,z,ecology.sample(x,z,site));
      const bank=moisture>.66||damp>.55;
      const coastal=water>.53&&s.y<11&&damp<.1&&sun>.43&&Math.hypot(x,z)>530;
      const cover=.53+.24*sin(.19*x+.09*z+sin(.43*z))+.23*cos(.08*x-.25*z);
      const chance=(.36+.62*cover+.25*damp+.15*bite)*(.52+.61*sun)*(1-.87*slope);
      if(rng()>chance*min(1,1.46*s.grass)||bite>.76)continue;
      const family=coastal?shore:bank?wet:sun<.46?shade:altitude>.38||slope>.39?ridge:
        bite>.14?pasture:s.tint>.54||moisture<.26?dry:open;
      const wave=.5+.26*sin(x*.091+z*.183)+.24*cos(z*.123-.11*x);
      const group=family[min(family.length-1,floor(family.length*(.88*wave+.12*rng())))];
      const u=rng(),kind=group[u<.36?0:u<.59?1:u<.75?2:3];
      const ear=kind<0,clump=(.66+.46*rng())*(companion?.86:1);
      const n=floor(clump*(ear?13+8*rng():5+5*rng()));
      const radius=(.37+rng()*.56)*clump;
      const h=(ear?.94:flowers[kind][1])*(.94+.21*rng())*(1-.22*slope-.25*bite);
      // Exactly representable 24-bit seed, independent of the position
      // of the tile in the currently loaded ring of habitat cells.
      list.push([x,z,radius,h,kind,n,256+floor(rng()*16776960),0]);
    }
    return list;
  }
  function at(i,j){
    const key=i+4096*j;
    if(!cache.has(key)){
      if(cache.size>=768)cache.delete(cache.keys().next().value);
      cache.set(key,colonies(i,j));
    }
    return cache.get(key);
  }
  return {field,at};
}

// The following camera only parts stems tall enough to cross its view.
// A soft, widening corridor remains clear up to the animal's muzzle.
export const sightlineGLSL=`
vec3 animalClearance(vec4 stalk){
  if(animalEye.w<=0.)return vec3(0.);
  vec2 path=animalEye.xz-elderEye.xz,delta=stalk.xz-elderEye.xz;
  float t=clamp(dot(delta,path)/max(dot(path,path),.00001),0.,1.);
  vec2 side=delta-path*t;
  float radius=.24+.53*t;
  float clearance=mix(elderEye.y,animalEye.y,t)-stalk.y;
  float tall=1.-smoothstep(.28,.99,clearance/max(.08,stalk.w));
  float mask=animalEye.w*tall*(1.-smoothstep(radius,radius+.68,length(side)));
  return vec3(side*(mask*.51),.965*mask);
}
`;
