import * as T from './lib/three.core.min.js';
import {fieldFeatures,orbits} from './fieldFeatures.js';
import {groom} from './pelage.js';
import {hart,hasHart,hartPigment,hartTint} from './hart.js';
import {fieldCoat,hasCoat} from './fieldCoats.js';

// Measurements are adult metres in bind pose. +Z faces the snout, Y is up.
// A single skinned mesh carries each animal including its eyes and antlers.
const {PI,cos,sin,hypot,sqrt,atan2,abs,max,min}=Math, TAU=2*PI;
const clamp=x=>min(1,max(0,x));
const warm=0xffedcb,black=0x241917,ink=0x171415,ivory=0xffedc8;
const {pelts,groomed}=typeof document==='undefined'?{}:await import('./coatMaterials.js');
const traits={
 // coat options, belly, saddle, height, hip z, shoulder z, stance width,
 // base of neck (y,z), head pivot (y,z), face length, muzzle drop, ear length
 deer:[null,0xb8a086,0x3e2e27,1.18,-.46,.414,.13,.92,.43,1.565,.873,.36,.109,.215],
 goat:[[0xcf955e,0xf0e3c8,0x60382b,0xb07140,0x473935,0xe8d4b3,0x91604a],0xecd8ac,0x483127,.79,-.326,.308,.111,.632,.32,.989,.607,.307,.114,.159],
 fox:[[0xc45521,0xc3682b,0xad451e],0xf1dfc4,0x983a19,.416,-.214,.225,.068,.325,.246,.435,.445,.203,.038,.116],
 rabbit:[[0x957251,0x896648,0x796354],0xe4d5b9,0x594639,.232,-.098,.088,.055,.162,.095,.257,.183,.139,.031,.16],
 boar:[[0x584339,0x644636,0x463830],0x704c36,0x352928,.82,-.353,.313,.119,.585,.327,.663,.601,.441,.112,.157],
 squirrel:[[0xb65828,0xa44221,0xcc6024],0xf6d7b1,0x832b16,.133,-.052,.063,.031,.088,.067,.133,.117,.082,.014,.046]
};
// Only the bind geometry is immutable. Even identical coats need separate
// skeletons, stride phases and facial controls. A palette is not a seed.
const forms=new Map();
const formKey=(species,seed,variant)=>species+':'+variant+':'+seed;
export const cachedCoat=a=>forms.has(formKey(a.species,a.seed,a.variant));

// Charge the typed arrays of released and prefetched coats. Referenced
// geometries stay pinned, irrespective of herd size or graphics preset.
export const coatStats={idleBytes:0,activeBytes:0,idleLimit:48*1024*1024,evictions:0};
// Coats often have identical topology. Some antlers have extra branches,
// so check every index before sharing. Keep separate Three attributes for
// independent WebGL disposal, sharing only the underlying typed array.
const topologies=new Map();
function internIndices(geo){
  const array=geo.index.array;
  candidate:for(const other of topologies.keys()){
    if(other.length!==array.length||other.constructor!==array.constructor)continue;
    for(let i=0;i<array.length;i++)if(array[i]!==other[i])continue candidate;
    geo.index.array=other;
    return;
  }
  topologies.set(array,{active:0,idle:0});
}
function charge(geo,active,idle){
  const bytes=geo.userData.coatBytes,index=geo.index.array,refs=topologies.get(index);
  const before=refs.active>0,wasIdle=!before&&refs.idle>0;
  refs.active+=active;refs.idle+=idle;
  // An index shared by active and idle coats is already pinned. Account
  // its bytes just once, moving them to idle when the last user leaves.
  coatStats.activeBytes+=active*bytes+index.byteLength*(Number(refs.active>0)-Number(before));
  coatStats.idleBytes+=idle*bytes+index.byteLength*(Number(!refs.active&&refs.idle>0)-Number(wasIdle));
  if(!refs.idle&&!refs.active)topologies.delete(index);
}
function register(key,geo){
  const info=geo.userData;
  info.coatKey=key;
  info.holders=0;
  internIndices(geo);
  info.coatBytes=0;
  for(const a of Object.values(geo.attributes))info.coatBytes+=a.array.byteLength;
  forms.set(key,geo);
}
function retainForm(key,geo){
  const info=geo.userData;
  const cold=!info.coatKey;
  if(cold)register(key,geo);
  if(info.holders++===0)charge(geo,1,cold?0:-1);
}
function keepIdle(geo,fromActive){
  const {coatKey}=geo.userData;
  forms.delete(coatKey);forms.set(coatKey,geo);
  charge(geo,fromActive?-1:0,1);
  if(coatStats.idleBytes<=coatStats.idleLimit)return;
  for(const [key,entry] of forms){
    if(entry.userData.holders)continue;
    forms.delete(key);
    charge(entry,0,-1);
    coatStats.evictions++;
    entry.dispose();
    if(coatStats.idleBytes<=coatStats.idleLimit)break;
  }
}
function releaseForm(geo){
  if(!geo.userData.coatKey){geo.dispose();return;}
  if(--geo.userData.holders>0)return;
  keepIdle(geo,true);
}
export function acceptCoat(animal,{index,attributes}){
  // A close encounter can win the race and build this skin synchronously.
  if(cachedCoat(animal))return;
  const geo=new T.BufferGeometry();
  for(const [name,{array,itemSize}] of Object.entries(attributes))
    geo.setAttribute(name,new T.BufferAttribute(array,itemSize));
  geo.setIndex(new T.BufferAttribute(index,1));
  register(formKey(animal.species,animal.seed,animal.variant),geo);
  keepIdle(geo,false);
}
export function buildCoat({species,seed,variant}){
  return buildBeast(species,seed,variant,true,true);
}
export function makeBeast(species,seed,variant,cinematic=false){
  return buildBeast(species,seed,variant,cinematic,false);
}
function buildBeast(species,seed,variant,cinematic,geometryOnly){
 const deer=species==='deer',fox=species==='fox',rabbit=species==='rabbit',boar=species==='boar',squirrel=species==='squirrel';
 const young=variant==='young',buck=deer&&variant==='male',small=rabbit||squirrel,goat=species==='goat';
 const [palette,belly,dorsal,H,hip,shoulder,stance,ny,nz,bindY,bindZ,L,drop,earH]=traits[species];
 const red=cinematic&&deer&&hasHart(),hy=red?1.305:bindY,hz=red?1.109:bindZ;
 const field=cinematic&&hasCoat(species);
 const cacheKey=formKey(species,seed,variant);
 let rng=seed>>>0;
 const random=()=>((rng=Math.imul(1664525,rng)+1013904223>>>0)/4294967296);
 const offset=random()*TAU;
 const cached=!geometryOnly&&cinematic&&forms.get(cacheKey);
 const coat=deer?new T.Color(...hartPigment(buck,young)).multiplyScalar(.89*hartTint(seed)).getHex():
   young&&boar?0xa4612e:palette[Math.abs(seed)%palette.length|0];
 const billy=goat&&variant==='male',pattern=goat?(seed>>>3)%6:0;
 const mark=goat&&(coat===0xf0e3c8||coat===0xe8d4b3)?0x583d2f:0xf4e4c7;
 const bones=[],pos=[],rgb=[],skin=[],weight=[],idx=[],C=new T.Color(),B=new T.Color();
 const sides=[-1,1];
 const root=new T.Group();
 root.name=species+' · '+variant;
 function bone(parent,name,x,y,z){
   const b=new T.Bone();
   b.name=name;b.position.set(x-(parent?.x||0),y-(parent?.y||0),z-(parent?.z||0));
   if(parent)parent.b.add(b);
   const id=bones.length;bones.push(b);
   return {x,y,z,b,id};
 }
 const body=bone(null,'Spine',0,0,0);
 const neck=bone(body,'Neck',0,ny,nz);
 const head=bone(neck,'Skull',0,hy,hz);
 const ears=[],legs=[],eyes=[],types=[];
 const region=(from,zone)=>{for(let j=from;j<pos.length/3;j++)types[j]=zone;};
 function vertex(b,x,y,z,color,tone=1,other=null,w=0){
   pos.push(x,y,z);
   if(typeof color==='number')C.setHex(color);else C.setHex(color[0]).lerp(B.setHex(color[1]),color[2]);
   const p=tone*(.935+.125*random());
   rgb.push(C.r*p,C.g*p,C.b*p);
   skin.push(b.id,other?.id||0,0,0);weight.push(1-w,w,0,0);
 }
 function join(prev,count){
   for(let i=0;i<count;i++){
     const j=(i+1)%count;
     idx.push(prev+i,prev+j,prev+j+count,prev+i,prev+j+count,prev+i+count);
   }
 }
 // Sweep ellipses around a piecewise backbone, using a transported normal
 // frame for bends in antlers, neck, brush and limbs.
 function tube(b,c,rows,n=12,fuzz=0){
   if(cached)return;
   let right=new T.Vector3(1,0,0);
   for(let k=0;k<rows.length;k++){
     const [x,y,z,w,h=w,part=b,to,blend]=rows[k];
     const u=rows[max(0,k-1)],v=rows[min(k+1,rows.length-1)];
     const d=new T.Vector3(v[0]-u[0],v[1]-u[1],v[2]-u[2]).normalize();
     if(abs(right.dot(d))>.99)right.set(0,1,0);
     const up=new T.Vector3().crossVectors(d,right).normalize();right.crossVectors(up,d);
     const at=pos.length/3;
     for(let j=0;j<n;j++){
       const a=TAU*j/n,s=sin(a),t=cos(a);
       const f=1+fuzz*(random()-.5),r=t*w*f,m=s*h*f;
       vertex(part,x+right.x*r+up.x*m,y+right.y*r+up.y*m,z+right.z*r+up.z*m,
         typeof c==='function'?c(k,s,t,j):c,1,to,blend);
     }
     if(k)join(at-n,n);
   }
 }
 function egg(b,c,x,y,z,w,h,d,n=8){
   if(cached)return;
   const rows=[];
   const m=max(4,Math.ceil(n*.62));
   for(let j=0;j<=m;j++){
     const a=PI*(j/m-.5);
     rows.push([x,y,z+d*sin(a),w*cos(a),h*cos(a)]);
   }
   tube(b,c,rows,n);
 }
 const silhouette=deer?[
    [-.735,.941,0,0],[-.696,.966,.121,.131],[-.617,.958,.182,.204],[-.502,.913,.217,.265],
    [-.38,.902,.216,.259],[-.22,.896,.211,.239],[0,.882,.214,.247],[.184,.881,.214,.266],
    [.337,.899,.212,.277],[.465,.898,.179,.263],[.547,.866,.124,.188],[.599,.871,0,0]]:
 goat?[
    [-.507,.634,0,0],[-.484,.642,.101,.109],[-.424,.632,.144,.162],[-.344,.608,.157,.197],
    [-.245,.597,.152,.191],[-.148,.577,.153,.203],[-.051,.562,.17,.215],[.046,.558,.168,.222],
    [.142,.57,.161,.213],[.235,.584,.154,.21],[.309,.594,.139,.197],[.37,.611,.122,.17],
    [.415,.589,.072,.119],[.443,.586,0,0]]:
 fox?[
    [-.344,.31,0,0],[-.31,.31,.068,.091],[-.242,.317,.105,.119],[-.15,.319,.101,.114],
    [-.037,.318,.089,.098],[.103,.307,.094,.112],[.207,.305,.103,.13],[.262,.307,.082,.126],[.33,.32,0,0]]:
 rabbit?[
    [-.226,.123,0,0],[-.195,.135,.074,.095],[-.137,.144,.106,.119],[-.065,.148,.105,.112],
    [.014,.14,.099,.097],[.098,.137,.085,.086],[.14,.141,.062,.078],[.18,.14,0,0]]:
 boar?[
    [-.594,.501,0,0],[-.55,.515,.103,.154],[-.475,.52,.184,.224],[-.36,.512,.212,.263],
    [-.22,.511,.231,.277],[-.05,.523,.237,.285],[.145,.543,.237,.304],[.294,.581,.225,.302],
    [.387,.58,.194,.269],[.482,.57,.148,.203],[.545,.563,0,0]]:
    [[-.129,.078,0,0],[-.107,.084,.04,.055],[-.06,.092,.057,.068],[0,.082,.054,.056],[.053,.081,.045,.051],[.089,.088,.039,.041],[.11,.091,0,0]];
 if(!field)tube(body,(k,s,t)=>{
   if(goat){
     // The piebald boundary curls around the ribs and varies between flanks.
     const side=(seed&4)?t:-t;
     const p=k+.71*sin(3.77*s+offset)+.58*side;
     const patch=pattern===1?p<3.7:pattern===2?p>4&&p<8.8:pattern===3?p<7.8&&s<.52:
       pattern===4?p>8.2:pattern===5?s<.34&&((p>2&&p<5.3)||p>8.6):false;
     const base=patch?mark:coat;
     return s>.89?[base,dorsal,.38]:[base,belly,clamp(-s-.35)];
   }
   if(deer&&k<3&&s>-.5)return k===2?[coat,belly,.66]:ivory;
   if(young&&boar&&s>0&&k>1&&k<8)return abs(s-.55)<.1||abs(s-.1)<.12?belly:coat;
   if(s<-.38)return [coat,belly,clamp((-s-.38)*2.8)];
   return [coat,dorsal,clamp((s-.28)*(boar?1.27:.81))];
 },silhouette.map(([z,y,w,h])=>[0,y,z,w,h]),24,.041);
 const torsoVertices=pos.length/3;
 if(boar&&!field)for(let i=0;i<79;i++){
   const k=2+Math.floor(random()*6),[z,y,w,h]=silhouette[k],next=silhouette[k+1],p=random();
   const x=(random()-.5)*.146,Y=y+h+(next[1]+next[3]-y-h)*p,Z=z+(next[0]-z)*p;
   tube(body,i%3?dorsal:coat,[[x,Y-.051,Z,.023],[x,Y-.006,Z-.027,.022],[x,Y+.013+.029*random(),Z-.093,0]],5);
 }
 const nr=deer?.155:goat?(billy?.131:.111):fox?.089:rabbit?.073:boar?.186:.043;
 const neckR=(t,w,h,b=neck,to,blend)=>[0,ny+t*(hy-ny),nz+t*(hz-nz),nr*w,nr*h,b,to,blend];
 if(!field)tube(neck,(k,s)=>buck?[coat,dorsal,.76]:s<-.22?(deer?[coat,dorsal,.5]:belly):[coat,dorsal,clamp(s*.69)],
   [neckR(-.26,.22,.22,body),neckR(-.01,1.14,1.39,body,neck,.34),
    neckR(.19,1.17,1.45,neck,body,.17),neckR(.42,1.04,1.24),neckR(.76,.79,.93),
    neckR(.96,.72,.74,neck,head,.56),neckR(1.12,.33,.39,head),neckR(1.17,0,0,head)],18,.065);
 // Scaled facial coordinates in units of muzzle length.
 const face=(c,x,y,z,w,h,d,n=10,b=head)=>egg(b,c,x*L,hy+y*L,hz+z*L,w*L,h*L,d*L,n);
 const wid=deer?.311:goat?.323:fox?.348:rabbit?.459:boar?.376:.41,D=drop/L;
 const mw=boar?.164:rabbit?.216:goat?.179:deer?.165:squirrel?.188:.114;
 const profiles=[
   [-.235,0,0,0],[-.167,.031,wid*.66,wid*.77],[-.04,.013,wid*.96,wid*1.04],
   [.125,0,wid,wid*1.153],[.265,-.027,wid*.962,wid*1.031],[.402,-.057,wid*.828,wid*.837],
   [.565,-D*.59,wid*.602,wid*.544],[.774,-D*.84,mw*1.12,mw],
   [.927,-D,mw,mw*.87],[.998,-D,mw*.51,mw*.6],[1.005,-D,0,0]];
 function headColor(k,s,t){
   if(goat){
     if(k>=7)return [belly,coat,.27];
     if(s>.45&&abs(t)<(pattern%2?.46:.3))return ivory;
     if(k>1&&k<7&&s>-.12&&s<.48)return [coat,dorsal,.78];
   }
   return s<-.33?[coat,boar?dorsal:belly,clamp((-s-.33)*2.77)]:[coat,dorsal,clamp(s*.34)];
 }
 if(!field)tube(head,headColor,
   profiles.map(([z,y,w,h])=>[0,hy+y*L,hz+z*L,w*L,h*L]),18,.024);
 const jaw=bone(head,'Jaw',0,hy-.2*L,hz+.29*L);
 const chin=goat&&!young?bone(head,'Beard',0,hy-.129,hz+.216):null;
 if(!field)face(boar?dorsal:belly,0,-D-.077,.679,mw*.917,.099,.267,10,jaw);
 const noseStart=pos.length/3;
 if(!field)face(boar?0x6d4740:rabbit?0xa56555:goat?0x5a4440:ink,0,-D+.035,.982,mw*.87,boar?.126:.073,boar?.082:.065,cinematic?22:12);
 region(noseStart,1);
 for(const s of sides){
   if(field){
     const [x,y,z]=orbits[species];
     const b=bone(head,'Orbit '+s,s*x*L,hy+y*L,hz+z*L);
     const e=bone(head,'Ear '+s,s*wid*L*.595,hy+wid*L*.581,hz-.011*L);
     eyes.push({b,s});ears.push({e,s});
     continue;
   }
   if(boar||deer||goat)face(ink,s*mw*.39,-D+.049,1.041,.028,.038,.015,7);
   const ex=wid*.706,ey=small?.056:.046,ez=.368;
   const eye=small?.088:fox?.067:goat?.076:deer?.063:.047;
   const orb=bone(head,'Orbit '+s,red?s*.095:s*ex*L,hy+(red?.012:ey*L),hz+(red?.115:(ez+.03)*L));
   eyes.push({b:orb,s});
   const eyeStart=pos.length/3;
   face(boar?dorsal:fox?0x6c341c:small?0x866048:0xbf9860,s*ex,ey,ez,eye*.915,eye*1.28,eye*1.51);
   face(ink,s*(ex+.014),ey,ez+.017,eye*.962,eye,eye*1.238);
   face(fox?0xdb8e31:goat?0xdbab51:0x80502d,s*(ex+eye*.41),ey,ez+.038,eye*.916,eye*.831,eye*.967);
   if(goat)face(ink,s*(ex+eye*1.194),ey,ez+.037,eye*.245,eye*.252,eye*.765);
   else face(ink,s*(ex+eye*.57),ey,ez+.049,eye*.782,eye*.779,eye*(fox?.377:.869));
   face(0xfff7e6,s*(ex+eye*1.188),ey+eye*.39,ez+.048+eye*.43,.014,.014,.014,6);
   if(cinematic){
     region(eyeStart,1);
     for(let j=eyeStart;j<pos.length/3;j++)skin[4*j]=orb.id;
   }
   if(fox){
     face(warm,s*.255,-.136,.182,.134,.129,.219);
     face(dorsal,s*.221,-.051,.491,.05,.086,.081);
   }
   if(!boar)face(fox||small||goat?ivory:0x936449,s*mw*.565,-D-.024,.827,mw*.714,.078,.138);
   if(boar&&variant!=='young'){
     const size=variant==='male'?1:.66;
     tube(head,0xffdfa1,[[.146,-.391,.73,.044],[.225,-.339,.788,.043],[.267,-.254,.8,.032],
      [.278,-.139,.78,.021],[.245,-.068,.753,0]].map(([x,y,z,r])=>[s*x*L,hy+(y*size-.33*(1-size))*L,hz+z*L,r*L*size]),8);
   }
   if(small||fox)for(let j=0;j<4;j++)tube(head,0x90735a,[
     [s*mw*L,hy-L*(D+.037),hz+L*(.79+j*.029),.0047*L],
     [s*.32*L,hy-L*(D+j*.021),hz+L*(.75+j*.066),.003*L],
     [s*.54*L,hy-L*(D+.096+j*.041),hz+L*(.62+j*.093),0]],4);
   const e=bone(head,'Ear '+s,s*wid*L*.595,hy+wid*L*.581,hz-.011*L);
   ears.push({e,s});
   const ewidth=earH*(rabbit?.155:squirrel?.312:goat?.261:deer?.282:.374);
   const earRows=(w,h,off)=>[[0,.48],[.33,1],[.62,.844],[.84,rabbit?.667:.476],[1,0]].map(([p,r])=>
      [e.x,e.y+earH*p*h,e.z+earH*(off-.125*p*p),r*ewidth*w,r*ewidth*w*.37]);
   tube(e,(k,a)=>k>=3&&(rabbit||squirrel)||fox&&a>0?black:coat,earRows(1,1,0),10);
   tube(e,boar?0x744a41:rabbit?0xb47268:fox?0xa16b4f:0xb18873,earRows(.729,.875,.057),9);
   if(squirrel)for(let j=0;j<4;j++)tube(e,dorsal,[[e.x,e.y+.69*earH,e.z-.052*earH,ewidth*.464],
       [e.x+ewidth*.43*(j-2),e.y+earH*(1.18+random()*.254),e.z-earH*(.11+j*.046),0]],5);
 }
 if(goat){
   const hornStart=pos.length/3;
   // Horn cores lean apart then sweep behind the withers. The transverse
   // growth ridges are modelled rings, tapering into the dark polished tips.
   const scale=(young?.163:billy?1:.542)*(.872+random()*.201);
   const rings=young?6:billy?25:17;
   for(const side of sides){
     const path=[];
     const count=field?rings*3:rings;
     for(let j=0;j<=count;j++){
       const t=j/count;
       const groove=field?.98+.038*cos(t*rings*TAU):j%2?.928:1.037;
       const width=(billy?.044:young?.019:.03)*(1-t)**.61*groove;
       path.push([side*(.045+scale*(.064*t+.116*t*t)),hy+.074+scale*(.691*t-.423*t*t),
         hz+.029-scale*(.127*t+.393*t*t),width,width*1.19]);
     }
     tube(head,(j,s)=>[j%(field?3:2)?0x927b60:0xb29c7f,0x493d34,clamp((j/count)**2.4-.06*s)],path,field?22:10,.043);
   }
   region(hornStart,3);
   if(!young){
     const length=(billy?.223:.082)*(.85+.22*random());
     const beard=pattern===0||pattern===5?dorsal:pattern===3?0xe9d4be:coat;
     for(let j=0;j<(field?86:9);j++){
       const u=field?8*random()-4:j-4;
       const x=u*.009,Y=hy-.129,Z=hz+.206+random()*(field?.043:.017);
       const r=field?.002+random()*.0038:.013;
       const h=length*(.82+random()*.18-.044*abs(u));
       tube(chin,[beard,dorsal,.19*random()],[
         [x,Y,Z,r],[x*.89,Y-.32*h,Z-.013,r*.89],
         [x*.74,Y-.74*h,Z-.019,r*.51],[x*.48+.016*(random()-.5),Y-h,Z-.046,0]],5);
     }
   }
 }
 if(buck)for(const side of sides){
   const antler=rows=>tube(head,(k,s)=>[0x493629,0xb99d79,clamp((k+max(0,s*.39))/(rows.length-1))],
     rows.map(([x,y,z,r])=>[x*side,hy+y,hz+z,r]),8,.18);
   const f=.014*random();
   antler([[.048,.063,.059,.038],[.072,.139,.081,.032],[.112,.219,.057,.028],[.15,.273,-.034,.025],
    [.209,.379,-.133,.026],[.272,.503,-.135,.023],[.315,.592,-.101,.019],[.352,.696,-.125,.013],[.368,.756+f,-.097,0]]);
   antler([[.085,.167,.067,.023],[.086,.192,.139,.023],[.072,.251,.206,.016],[.059,.331,.251,0]]);
   antler([[.137,.251,.004,.021],[.155,.292,.089,.016],[.169,.407,.134,0]]);
   antler([[.212,.383,-.131,.019],[.228,.449,-.043,.017],[.227,.568,.05,0]]);
   antler([[.311,.587,-.098,.024],[.303,.671,-.022,.015],[.279,.769,.001,0]]);
   antler([[.313,.598,-.105,.021],[.395,.616,-.15,.012],[.443,.672,-.202,0]]);
   for(let i=0;i<8;i++)egg(head,0xb39776,side*.071+.032*cos(i*PI/4),hy+.139,hz+.079+.032*sin(i*PI/4),.009,.013,.01,6);
 }
 const tailPath=deer?[[.989,-.641,.047],[.929,-.714,.06],[.856,-.727,.041],[.806,-.742,0]]:
   goat?[[.689,-.424,.029],[.731,-.503,.036],[.798,-.557,.041],[.842,-.583,.03],[.869,-.603,.021],[.909,-.62,0]]:
   fox?[[.344,-.282,.053],[.313,-.385,.071],[.247,-.483,.088],[.212,-.588,.092],[.199,-.711,.086],[.213,-.814,.063],[.263,-.932,0]]:
   squirrel?[[.094,-.085,.021],[.135,-.138,.034],[.215,-.157,.051],[.281,-.153,.061],[.342,-.113,.057],[.368,-.055,.041],[.357,.005,0]]:
   rabbit?[[.139,-.185,.022],[.15,-.223,.045],[.174,-.259,.036],[.206,-.275,0]]:
   [[.632,-.494,.018],[.59,-.619,.014],[.462,-.656,.013],[.374,-.646,.015],[.31,-.674,.025],[.269,-.711,0]];
 const tail=bone(body,'Tail',0,tailPath[0][0],tailPath[0][1]);
 const tip=bone(tail,'Tail tip',0,tailPath[3][0],tailPath[3][1]);
 const brush=[];
 for(let j=0;j<tailPath.length;j++){
   const [y,z,w]=tailPath[j];
   brush.push([0,y,z,w,w*1.11,tail,tip,clamp((j-1)/4)]);
   if((fox||squirrel)&&j<tailPath.length-1){
     // Cubic interpolation rounds the long guard hairs over the bend.
     const sample=i=>(9*(tailPath[j][i]+tailPath[j+1][i])-tailPath[max(0,j-1)][i]-tailPath[min(tailPath.length-1,j+2)][i])/16;
     brush.push([0,sample(0),sample(1),sample(2),sample(2)*1.11,tail,tip,clamp((j-.5)/4)]);
   }
 }
 tube(tail,(k,s,t)=>{
   if(field&&fox)return k<8?[coat,dorsal,.31+.26*s]:[0x70331b,0xe4d5b5,clamp((k-8)*.65+.19*t+.26*s)];
   if(field&&squirrel)return [coat,0xbf8f61,clamp((.48+.49*t)*.69+.28*s)];
   if(field&&rabbit)return [ivory,dorsal,clamp(.22-s*.94)];
   return fox&&k>=10||rabbit||goat&&s>.22?ivory:boar?dorsal:[coat,dorsal,clamp(t*.56)];
 },brush,field?30:18,field?.059:squirrel?.106:.123);
 // Cloven hooves, black stockings, white paws, and a continuous skin
 // across each stifle, hock and metatarsal.
 const footH=H*(small?.145:fox?.101:boar?.082:.071);
 for(const front of [false,true])for(const s of sides){
   const x=s*stance*(front?.913:1.054),y=H*(front?.707:.742),z=front?shoulder:hip;
   const c=bone(body,front?'Shoulder':'Hip',x,y,z);
   const k=bone(body,front?'Elbow':'Stifle',x,H*.521,z);
   const h=bone(body,front?'Wrist':'Hock',x,H*.273,z);
   const f=bone(body,'Foot',x,footH,z);
   legs.push({front,s,c,k,h,f});
   const thick=deer?.089:goat?.066:boar?.107:rabbit?.044:fox?.051:.021;
   if(!front&&small&&!field){
     // Rabbits and squirrels carry most of their muscle in their haunches.
     egg(c,(i,s)=>[coat,belly,clamp((-s-.43)*1.93)],x*1.036,H*.464,z,thick*1.29,H*.433,H*.344,12);
   }
   const limb=(a,t,d,r,b,p)=>[x,t*H,z,d*thick,r*thick,a,b,p];
   const tones=(j,s)=>goat&&j>(front?5:6)&&pattern%2?ivory:fox&&j>3?0x33201c:small&&j>5?belly:j>6?dorsal:[coat,dorsal,clamp(.25*abs(s)+(j>4?.23:0))];
   if(!field)tube(c,tones,[
     limb(c,.927,.016,.016,body,.94),limb(c,.82,.883,1.54,body,.51),limb(c,.702,1.04,front?1.48:1.97),
     limb(c,.588,.821,front?.984:1.43,k,.32),limb(k,.521,.675,.78),
     limb(k,.456,.536,.714,h,.24),limb(h,.31,.384,.482,k,.22),limb(h,.273,.397,.451),
     limb(f,.163,.286,.394,h,.39),limb(f,footH/H,.37,.38),limb(f,footH/H*.61,0,0)
   ],10);
   if(field&&small&&!front){
     // The haunch can pivot all the way back during sitting. Keep the
     // curved hock connected to the plantar pad throughout that rotation.
     const shank=(j,u)=>[coat,belly,clamp(.14+.17*u)];
     tube(c,shank,[limb(c,.692,.73,1.05,body,.61),limb(c,.602,1.18,1.42,k,.61),
       limb(k,.521,1.09,1.28),limb(k,.419,.81,1.02,h,.48),limb(h,.273,.628,.941),
       limb(h,.221,.572,.733,f,.43),limb(f,.145,.56,.691),limb(f,.122,0,0)],16);
   }
   if(field&&small&&front){
     tube(c,(j,u,t)=>[coat,belly,clamp(.189-.217*s*t+.178*u-.064*(j>4))],[
       limb(c,.793,.661,.784,body,.62),
       limb(c,.709,1,1.04),limb(c,.61,.941,.978,k,.445),
       limb(k,.521,.712,.777),limb(k,.406,.623,.715,h,.46),
       limb(h,.273,.53,.583),limb(h,.181,.537,.511,f,.52),
       limb(f,.145,.461,.512),limb(f,.128,0,0)
     ],17);
   }
   const toes=pos.length/3;
   if(field&&(goat||boar)){
     for(const t of sides){
       const w=footH*(boar?.334:.289),L=footH*(boar?.984:.863);
       const shape=[[-.68,.67,0,.02],[-.534,.671,.833,.453],[-.267,.646,1.03,.61],
         [.21,.558,1,.538],[.692,.417,.902,.412],[.936,.267,.61,.262],[1.03,.187,0,0]];
       tube(f,(i,u)=>[0x201b19,0x66503f,clamp(.53+.481*u-i*.058)],
        shape.map(([v,y,r,h])=>[x+t*w*(1.04-.098*v),footH*y,z+v*L,w*r,footH*h]),14);
       tube(f,0x423229,[[x+t*w,1.54*footH,z-L*.26,w*.52],
          [x+t*w,1.379*footH,z-L*.44,w*.49],[x+t*w,1.133*footH,z-L*.625,0]],9);
     }
   }else if(goat){
     for(const t of sides)egg(f,0x332720,x+t*.017,footH*.586,z+.013,.016,footH*.584,.044,8);
     egg(f,0x48352c,x,footH*.932,z-.014,.026,footH*.469,.025,7);
   }else if(boar||deer){
     for(const t of sides)egg(f,0x332c27,x+t*.021,footH*.627,z+.016,.024,footH*.621,.061,8);
     egg(f,dorsal,x,footH*.921,z-.027,.033,footH*.446,.032,7);
   }else if(field){
     const w=thick*(fox?.596:squirrel?.629:.554);
     const L=thick*(front?(fox?.942:.794):fox?.958:rabbit?1.601:1.402);
     const paw=fox?0x2d211b:coat;
     const shade=fox?0x211514:rabbit?0xb49d82:0x9c5230;
     const padY=footH*(front?.579:.501);
     const pelt=(j,u)=>[paw,shade,clamp(.32-.57*u+.22*j/11)];
     egg(f,pelt,x,padY,z+L*.356,w,padY*.96,L,14);
     egg(f,pelt,x,footH*.942,z,w*.95,footH*.552,L*.454,14);
     const digits=squirrel&&!front?5:4;
     for(let j=0;j<digits;j++){
       const d=(2*j+1-digits)/digits;
       const zz=z+L*(1.272-.26*d*d),xx=x+d*w;
       egg(f,pelt,xx,.346*footH,zz,w*.331,footH*.328,L*(squirrel?.462:.341),10);
     }
     const nails=pos.length/3;
     if(fox||squirrel)egg(f,0x463228,x,footH*.148,z+L*.561,w*.71,footH*.135,L*.552,11);
     for(let j=0;j<digits;j++){
       const d=(2*j+1-digits)/digits,zz=z+L*((squirrel?1.441:1.329)-.26*d*d),xx=x+d*w;
       tube(f,fox?0x272120:0x735435,[
         [xx,.391*footH,zz+L*.087,w*.092],[xx,.311*footH,zz+L*.259,w*.089],
         [xx,.054*footH,zz+L*.411,0]],7);
     }
     region(nails,4);
   }else{
     const pw=thick*(fox?.612:.583),len=(front||fox?1.13:1.84)*thick;
     const paw=fox?black:rabbit?0x937355:0x7a371e;
     egg(f,paw,x,footH*.544,z+len*.442,pw,footH*.539,len,8);
     for(let j=-1;j<=1;j++){
       const zz=z+len*(1.343-.12*abs(j)),xx=x+j*pw*.52;
       egg(f,fox?ink:rabbit?0x9b8068:0x8c572f,xx,footH*.358,zz,pw*.386,footH*.31,len*.294,6);
     }
   }
   if(!field||boar||goat)region(toes,4);
 }
 // A lifted acorn follows the paws into the seated gnawing pose.
 const nut=squirrel?bone(body,'Acorn',0,0,0):null;
 if(nut){
   const kernel=pos.length/3;
   egg(nut,0x996132,0,0,0,.013,.019,.013,field?18:9);
   egg(nut,0x5f3919,0,-.012,0,.014,.009,.014,field?18:9);
   tube(nut,0x664725,[[0,-.018,0,.002],[.004,-.024,0,.001]],5);
   if(field)region(kernel,4);
 }
 const makeGeometry=()=>{
 const config={young,buck,variant,seed,ears,head,body,neck,jaw,tail,tip,legs,eyes,vertex,egg,tube,types,skin,
   weight,pos,rgb,idx,hy,hz,ny,nz,H,deer,species};
 if(red){
   pos.length=rgb.length=idx.length=types.length=skin.length=weight.length=0;
   hart(config);
 }else if(field){
   const paint={hip,shoulder,coat,belly,dorsal,L,drop,pattern,mark,earH,random};
   fieldCoat(config,paint);
   fieldFeatures(config,paint);
 }
 const geo=new T.BufferGeometry();
 // Finer underfur for the small species, keeping noise stable when posed.
 geo.setAttribute('guardScale',new T.BufferAttribute(new Float32Array(pos.length/3).fill(1/sqrt(H)),1));
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
 geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(skin,4));
 geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weight,4));
 geo.setIndex(idx);geo.computeVertexNormals();
 if(cinematic){
   const detailed=groom(geo,config);
   geo.dispose();
   return detailed;
 }
 if(deer&&young){
   // Reserve the negative channel for fawn pigment in low-detail coats.
   for(let j=0;j<torsoVertices;j++)geo.attributes.guardScale.setX(j,-1);
 }
 return geo;
 };
 const geo=cached||makeGeometry();
 // Drop intermediate loft arrays once their typed GPU buffers are built.
 pos.length=rgb.length=skin.length=weight.length=idx.length=types.length=0;
 if(geometryOnly)return geo;
 if(cinematic)retainForm(cacheKey,geo);
 const mesh=new T.SkinnedMesh(geo,cinematic?groomed:pelts);mesh.name=species;
 if(field){
   const radius=orbits[species][3]*L;
   mesh.userData.orbitRadii=[radius,radius,radius];
 }
 mesh.add(body.b);mesh.bind(new T.Skeleton(bones));
 mesh.boundingSphere=new T.Sphere(new T.Vector3(0,H*.727,0),H*2.49);
 mesh.castShadow=mesh.receiveShadow=true;
 root.add(mesh);
 const reach=hypot(hy-ny,hz-nz);
 const neckAngle=atan2(hy-ny,hz-nz);
 const targets=deer?[.330,.652]:goat?[.296,.512]:fox?[.148,.387]:boar?[.376,.447]:rabbit?[.092,.253]:[.048,.22];
 const stepLength=deer?1.36:goat?.928:fox?.672:boar?.887:rabbit?.482:.303;
 let lower=0,look=0,rest=0,sit=0,stalk=0,moving=0,berry=0,gnaw=0;
 let cycle=offset,lastDistance=0,lastClimb=0;
 const strideLimit=deer?3.44:goat?2.46:fox?1.7:boar?2.03:rabbit?.968:.711;
 function pose(a,time,dt,groundAt){
   const t=time+offset,v=a.speed||0,e=a.elapsed||0,state=a.state;
   const vertical=(a.climb||0)-lastClimb;
   lastClimb=a.climb||0;
   const climbing=abs(vertical)>.0001;
   const allFours=state==='drink'||state==='graze'||state==='forage';
   const motion=climbing?1:clamp(v/(H*.41)),scared=state==='flee'||state==='chase';
   const rapid=climbing?1:clamp((v/stepLength-1.73)/2.33);
   const smoothing=1-Math.exp(-max(0,dt)*7);
   const up=small&&!a.climb&&!motion&&(state==='alert'||squirrel&&state==='forage'&&e>.73);
   moving+=(motion-moving)*smoothing;
   sit+=(Number(up)-sit)*smoothing;
   lower+=((allFours&&!up?1:0)-lower)*smoothing;
   look+=(Number(state==='alert')-look)*smoothing;
   const liesDown=deer||(field&&goat);
   const settle=liesDown&&!motion&&dt<.8?1-Math.exp(-max(0,dt)*2.76):smoothing;
   rest+=(Number(state==='rest')-rest)*settle;
   stalk+=(Number(state==='hunt')-stalk)*smoothing;
   berry+=(Number(state==='forage'&&a.food?.kind==='berries')-berry)*smoothing;
   gnaw+=(Number(up&&state==='forage')-gnaw)*smoothing;
   // Integrate distance, shortening the support interval as strides grow
   // into bounds. Adjust cadence for scale and climbing as well as speed.
   const length=stepLength+rapid*(strideLimit-stepLength);
   const distance=a.phase||0;
   cycle+=(distance-lastDistance+abs(vertical))/(length*(a.scale||1));
   lastDistance=distance;
   const bounce=sin(TAU*cycle),bend=(1-cos(TAU*cycle))*.5;
   const leap=state==='pounce'?sin(PI*clamp(e/.53)):0;
   const rise=moving*((small?.154:rapid*.109)*bend-.019*cos(2*TAU*cycle));
   const wallow=boar&&a.food?.kind==='wallow'?rest:0;
   const folded=liesDown?rest*rest*(3-2*rest):0;
   const crouch=rest*(small?.036:fox?.113:.029)+stalk*.121+lower*(boar?.061:fox?.081:.034)+.195*wallow+folded*(deer?.469:.382);
   // Hindquarters rise first and forelegs unfold under the brisket.
   const tilt=sit*(squirrel?-.871:-.754)+.047*rapid*bounce*moving+.034*lower+.27*folded*(1-folded);
   const bodyLift=H*(rise-crouch+.017*leap+.007*sin(3*t))+sit*(-hip)*.868;
   body.b.position.y=bodyLift+leap*H*.867;
   body.b.rotation.x=tilt;
   body.b.rotation.z=wallow*.166*sin(t*2.61)+.014*sin(t*1.289)*(1-moving)+.029*moving*bounce;
   // The eye sits in a lid-shaped orbit. Its bony rim remains still.
   const blink=max(0,cos(1.49*t+.5*sin(t*.85)))**107;
   for(const {b} of eyes)b.b.scale.y=1-.963*blink;
   const rot=root.rotation,scale=a.scale||1,yaw=a.yaw||0;
   const groundY=(x,z)=>{
     if(!groundAt||a.climb||!Number.isFinite(a.y))return 0;
     const X=a.x+scale*(x*cos(yaw)+z*sin(yaw)),Z=a.z+scale*(z*cos(yaw)-x*sin(yaw));
     return (groundAt(X,Z)-root.position.y)/scale+sin(rot.x)*z-sin(rot.z)*x;
   };
   const chew=sin(t*10.2+sin(t*2.31));
   const neckY=ny*cos(tilt)-nz*sin(tilt)+bodyLift;
   const pulse=sin(2.17*t);
   const browsing=(deer?.31:goat?.271:boar?.197:fox?.218:rabbit?.178:0)/(a.scale||1);
   const feedingHeight=targets[0]+berry*(browsing+.024*pulse)+(lower>.01?groundY(0,a.spec?.reach||hz)*.92:0);
   const feedAngle=asinSafe((feedingHeight-neckY)/reach);
   const incline=(red?.945:neckAngle)+.054*pulse+.127*look-.23*stalk-(liesDown?.063:.662)*rest;
   const nPitch=(neckAngle-incline)*(1-lower)+(neckAngle-feedAngle+.022*chew)*lower;
   neck.b.rotation.set(nPitch-tilt,.156*sin(t*1.445)*(1-moving*.76),.024*cos(t*1.83));
   head.b.rotation.set((targets[1]*lower+.032*chew*lower-.155*berry)-nPitch+(liesDown?.036:.217)*rest-.068*look,
     (.184*look+.058)*sin(t*2.167),.051*(1-moving)*sin(t*2.58));
   jaw.b.rotation.x=.092*lower*(1+chew)+.066*sit*(1+sin(t*14));
   // The beard sweeps back against the brisket as the nose reaches the grass.
   if(chin)chin.b.rotation.x=.936*lower-.831*berry+.195*moving+.053*pulse;
   for(const {e,s} of ears){
     const twitch=max(0,sin(3.71*t+s*2))**12;
     e.b.rotation.set((red?-.61+.16*sin(t*1.74+s):0)-.214*rest-.69*moving*(small?1:.45)+.161*twitch,
       s*(red?.22+.25*sin(t*1.812+s):field?.063+.304*sin(t*1.814+s):-.302),
       -s*((red?.732:deer?.926:goat?1.283:boar?.741:fox?.331:.203)+.14*twitch-.144*look));
   }
   tail.b.rotation.set(squirrel?.88*sit-.711*moving+.14*pulse:fox?.18*pulse:deer?-.18*look:goat?.166*sin(t*5)-.32*rest:.037*sin(t*6),
     .31*sin(t*3.1)+.161*moving*bounce,.148*cos(3.17*t));
   tip.b.rotation.y=.337*sin(t*3.1-.8);
   tip.b.rotation.x=.163*sin(t*3.6)+.24*scared;
   for(const leg of legs){
     const {front,s,c,k,h,f}=leg;
     const bound=small?1:rapid;
     const ph=(cycle+(s>0?.5-.414*bound:0)+(front?.5-.157*bound:0))%1;
     const support=.544-.256*rapid;
     const swing=clamp((ph-support)/(1-support));
     const swingHeight=sin(PI*swing);
     const step=min(length*support,stepLength*(boar?.632:.734))*moving;
     const offsetZ=step*(swing===0?.5-ph/support:-.5*cos(PI*swing));
     const footY=footH+H*(swingHeight*moving*(boar?.123:small?.138:.141+.112*bound)+.632*leap);
     const y=c.y*cos(tilt)-c.z*sin(tilt)+body.b.position.y;
     const z=c.z*cos(tilt)+c.y*sin(tilt);
   const Z=c.z+offsetZ+(front?1:-1)*H*(.099*rest+.277*leap)+H*(front?(rabbit?-.077:-.141):.189)*sit+(front?gnaw*.033:0)
     +folded*H*(front?-.215:.331)+.043*s*H*(1-moving)*(1-folded);
   const terrainY=max(-H*.20,min(H*.22,groundY(c.x,Z)));
   const Y=footY+terrainY+(front?sit*H*.693+gnaw*(.005*chew+.026):0)-c.x*sin(body.b.rotation.z);
     // Move the hock back on the hind limb, then solve the two upper
     // segments in the sagittal plane. Feet plant during the support stroke.
     const sign=front?-1:1;
     const ankleZ=Z-sign*H*((front?.017:small?.132:.093)+.061*swingHeight*moving+.053*rest+folded*.151)-(front?sit*.132*H:0);
     const ankleY=Y+max(.004,(y-Y)*(front?.354:.293))*(1-.66*folded)+(front?.047*H*sit:0);
     const dy=y-ankleY,dz=ankleZ-z,len=max(.001,hypot(dy,dz));
     const boundKnee=front?.099:small?.16:.158;
     const bow=sign*min(H*boundKnee,sqrt(max(.000123*H*H,((front?.202:small?.276:.247)*H)**2-.25*len*len)));
     const kneeY=max(Y+.012,(y+ankleY)*.5+bow*dz/len)*(1-folded)+(Y+H*(front?.09:.113))*folded;
     const kneeZ=((z+ankleZ)*.5+bow*dy/len)*(1-folded)+(z+sign*H*.114)*folded;
     // Rest-pose stations are translated to their solved centres, preserving
     // a level paw beneath each elastic leg.
     function anchor(j,Y,Z,r){
       const u=Y-body.b.position.y,v=Z;
       j.b.position.set(j.x,u*cos(tilt)+v*sin(tilt),v*cos(tilt)-u*sin(tilt));j.b.rotation.x=r-tilt;
     }
     const a1=atan2(z-kneeZ,y-kneeY),a2=atan2(kneeZ-ankleZ,kneeY-ankleY),a3=atan2(ankleZ-Z,ankleY-Y);
     anchor(c,y,z,a1*.472);anchor(k,kneeY,kneeZ,(a1+a2)*.286);anchor(h,ankleY,ankleZ,(a2+a3)*.366);
     h.b.scale.z=1;
     if(folded){
       // Fold the knees outside the brisket, keeping the pasterns inside.
       k.b.position.x+=s*folded*H*.045;h.b.position.x+=s*folded*H*.052;
       h.b.rotation.x+=a2*.89*folded;
       h.b.scale.z=1+.17*folded;
     }
     const sole=groundAt&&!a.climb?atan2(groundY(f.x,Z-.05)-groundY(f.x,Z+.05),.1):0;
     anchor(f,Y,Z,(front?sit*1.141-gnaw*1.571:0)+max(-.5,min(.5,sole))*(1-swingHeight*moving));
     if(front){
       f.b.position.x=f.x*(1-.213*sit-.242*gnaw);
       h.b.position.x=h.x*(1-.091*sit-.207*gnaw);
       if(nut){
         anchor(nut,Y+.015,Z+.024,.291);
         nut.b.scale.setScalar(max(.0001,gnaw));
       }
     }
   }
 }
 pose({state:'idle'},0,0);
 return {root,pose};
}
function asinSafe(x){return Math.asin(max(-1,min(1,x)))}
export function beastDispose(root){
 root.traverse(o=>{if(o.isSkinnedMesh){o.skeleton.dispose();releaseForm(o.geometry);}});
 root.removeFromParent();
}
