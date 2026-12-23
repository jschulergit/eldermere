// A continuous, muscle-shaped red-deer skin. The bind pose has a forward
// neck to leave similar room for an alert stag and one lowering to drink.
const name='hart.bin';
const raw=typeof document==='undefined'?null:await (await fetch('assets/'+name)).arrayBuffer();
const count=raw?new Uint32Array(raw,0,2):[0,0];
const shell=raw?new Float32Array(raw,8,count[0]*3):null;
const faces=raw?new Uint32Array(raw,8+count[0]*12,count[1]*3):null;
const {sin,cos,abs,min,max,exp,hypot,PI}=Math,tau=2*PI;
const unit=v=>min(1,max(0,v));
const smooth=v=>{const t=unit(v);return t*t*(3-2*t);};
const bump=t=>exp(-t*t);
const mix=(x,y,w)=>x+(y-x)*w;
export const hasHart=!!shell;
// Share the base linear pigment with the simpler herd skins so a change
// in mesh detail cannot turn a dark stag into a bright chestnut one.
export const hartPigment=(buck,young)=>buck?[.126,.073,.048]:young?[.353,.159,.068]:[.231,.122,.065];
export const hartTint=seed=>[.958,1.06,.804][seed%3];
export function hart(cfg){
 const {young,buck,seed,ears,head,body,neck,jaw,tail,tip,legs,eyes,egg,tube,types,skin,
   weight,pos,rgb,idx,hy,hz}=cfg;
 let seed0=seed>>>0;
 const random=()=>((seed0=Math.imul(1664525,seed0)+1013904223>>>0)/4294967296);
 function part(type,build){
   const first=pos.length/3;
   build();
   for(let i=first;i<pos.length/3;i++)types[i]=type;
 }
 const dusk=hartPigment(buck,young);
 const ash=[.68,.531,.352],white=[.94,.83,.649],dark=[.033,.021,.018];
 const hues=hartTint(seed);
 const K=1.305,J=1.109;
 const blend=(c,color,f)=>{
   for(let i=0;i<3;i++)c[i]=mix(c[i],color[i],f);
 };
 const freckles=[];
 if(young){
   for(let k=0;k<5;k++)for(let j=0;j<13;j++){
     const z=-.63+.083*j+random()*.048;
     const y=1.118-.067*k+.027*cos(z*6)+.049*random();
     if(random()>.23)freckles.push([y,z,.012+random()*.018]);
   }
 }
 const gaussian=(u,v)=>exp(-u*u-v*v);
 const legMap=[[legs[0],legs[1]],[legs[2],legs[3]]];
 for(let i=0;i<count[0];i++){
   let X=shell[i*3],Y=shell[i*3+1],Z=shell[i*3+2];
   const x=abs(X),h=Y-K,l=Z-J;
   const t=((Y-.92)*.385+(Z-.43)*.679)/.609266;
   const up=(Y-.92)*.87-(Z-.43)*.4933;
   const cervical=smooth((t-.047)*2.57)*smooth((Z-.32)*4.2);
   const skull=smooth((t-.71)*3.94);
   const throat=unit(cervical*(1-skull));
   const front=Z>0,leg=legMap[front?1:0][X>0?1:0];
   const upper=smooth((.923-Y)/.253)*smooth((abs(Z)-.169)/.224)*smooth((x-.039)/.069);
   const limb=mix(1,upper,smooth((Y-.509)/.083));
   let b=body,to=body,amount=0,third=0;
   const c=dusk.slice();
   const fleck=.44*sin(38*Y+sin(69*Z)+4*X)+.67*cos(3*Y+14*Z-6*X)+.24*sin(71*Z+X*31);
   const rump=smooth((-Z-.53)*10)*smooth((1.085-Y+.017*fleck)*15)*smooth((.182-x)*17);
   blend(c,ash,.86*rump);
   const back=smooth((Y-1.016+fleck*.009)*6);
   blend(c,dark,.33*back+.35*back*bump(x/.047));
   // Long muscle bands, the faint hollow in front of the hip, and light
   // underbelly. Preserve a continuous coat across the scapula and ribcage.
   blend(c,dark,.32*gaussian((Z+.282)/.081,(Y-.899)/.121));
   blend(c,[.317,.191,.104],.25*gaussian((Z+.49)/.156,(Y-.93)/.184));
   blend(c,dark,.23*gaussian((Z-.26-.14*(1.-Y))/.058,(Y-.851)/.152));
   blend(c,dark,.22*gaussian((Z-.376)/.065,(Y-.803)/.114));
   blend(c,ash,.166*gaussian((Z-.325)/.049,(Y-.931)/.156));
   blend(c,ash,.53*smooth((.799-Y+fleck*.013)*6)*smooth((.39-abs(Z))*10)*smooth((Y-.52)*12));
   if(young)for(const [a,q,r] of freckles){
     if(abs(a-Y)>.049||abs(q-Z)>.049)continue;
     blend(c,white,smooth((r-hypot(a-Y,q-Z)+.004*sin(186*Z+49*X)+.007)*70)*.89);
   }
   if(limb>0){
     third=1-limb;
     if(Y>.575){b=leg.c;to=leg.k;amount=smooth((.76-Y)/.185);}
     else if(Y>.324){b=leg.k;to=leg.h;amount=mix((.575-Y)/.251,smooth((.575-Y)/.251),.28);}
     else {b=leg.h;to=leg.f;amount=unit((.324-Y)/.217);}
     const ankle=smooth((.67-Y)*2.3),inner=smooth((.125-x)*14);
     blend(c,dark,ankle*.47*limb);
     blend(c,ash,limb*inner*.54);
     blend(c,[.248,.167,.09],.52*limb*bump((Y-.172)/.017));
     blend(c,dark,.6*limb*smooth((.12-Y)*23));
   }
   if(cervical>0){
     if(skull>0){b=neck;to=head;amount=skull;third=0;}
     else {b=body;to=neck;amount=cervical;third=0;}
     const mane=smooth((t-.026+.012*fleck)*3.3)*(1-smooth((t-.731)*5));
     blend(c,dark,mane*(buck?.846:.284));
     blend(c,ash,.24*throat*gaussian((up+.145)/.06,(t-.771)/.182));
     if(skull>0){
       const brow=gaussian((l-.097)/.15,(h-.04)/.051);
       const ring=gaussian((l-.114)/.049,(h-.009)/.031);
       const tear=gaussian((l-.148)/.035,(h+.012)/.014);
       blend(c,[.147,.094,.051],skull*.81);
       blend(c,[.427,.307,.221],brow*.94);
       blend(c,dark,bump(x/.051)*skull*.62);
       blend(c,ash,.175*skull*smooth((l-.087)*7));
       blend(c,[.027,.014,.012],unit(.92*ring+.91*tear+.36*brow));
       blend(c,white,.6*gaussian((l-.11)/.042,(h-.049)/.009));
       blend(c,white,.51*gaussian((l-.193)/.12,(h+.14)/.04));
       blend(c,dark,.8*gaussian((l-.326)/.044,(h+.092)/.041));
       blend(c,ash,.54*gaussian((l-.305)/.056,(h+.132)/.021));
       blend(c,white,.38*gaussian((l-.009)/.106,(h+.136)/.04));
     }
   }
   let width=1;
   if(buck)width+=.113*throat+.064*smooth((Y-.735)*8)*(1-skull);
   else width-=.13*smooth((Y-.64)*5)*(1-skull);
   // Longer-legged, narrow chested fawns have larger heads in proportion.
   if(young)width-=.052*(1-skull);
   pos.push(X*width,Y,Z);
   const brightness=hues*(.866+.055*fleck+.115*random())*(1-.26*smooth((.742-Y)*11)*smooth((Y-.481)*7));
   rgb.push(c[0]*brightness,c[1]*brightness,c[2]*brightness);
   skin.push(b.id,to.id,0,0);weight.push((1-amount)*(1-third),amount*(1-third),third,0);
 }
 for(const k of faces)idx.push(k);
 const face=(b,color,x,y,z,r,h,d,n=16)=>egg(b,color,x,hy+y,hz+z,r,h,d,n);
 // Black moist rhinarium and nostrils, pale muzzle blaze, jaw and lower lip.
 part(1,()=>face(head,0x191614,0,-.097,.354,.049,.027,.033,28));
 face(jaw,0xafa081,0,-.143,.227,.048,.024,.133,24);
 face(jaw,0x51362a,0,-.15,.31,.044,.016,.049,22);
 face(jaw,0xc4b696,0,-.158,.294,.044,.016,.056,20);
 for(const side of [-1,1]){
   const s=side;
   part(1,()=>{
     face(head,0x221d1b,s*.035,-.097,.354,.026,.024,.031,23);
   });
   tube(head,0x110e0b,[[s*.041,hy-.107,hz+.385,.001],
     [s*.048,hy-.101,hz+.378,.006],[s*.052,hy-.095,hz+.373,.007],
     [s*.059,hy-.093,hz+.365,.006],[s*.060,hy-.092,hz+.351,.003],
     [s*.058,hy-.094,hz+.342,.0005]],11);
   const lip=(Y,Z,W)=>[s*(.064-.27*(Z-.25)),hy+Y,hz+Z,W];
   tube(jaw,0x251712,[lip(-.127,.236,0),lip(-.133,.255,.0023),lip(-.14,.29,.0031),
      lip(-.145,.33,.0038),lip(-.14,.36,.002),lip(-.135,.372,0)],9);
   for(let j=0;j<11;j++){
     const y=hy-.13+random()*.021,z=hz+.277+random()*.061,bend=random()*.027;
     tube(head,j%3?0x443429:0x97785f,[[s*.051,y,z,.00052],[s*.075,y-.009,z+bend,.00044],
       [s*(.086+random()*.021),y-.021-random()*.019,z+1.5*bend,0]],4);
   }
   const eye=eyes.find(e=>e.s===s).b;
   const orbital=(a,x,w,h)=>[s*(.1005+.012*cos(a)*cos(a)-.008*cos(a)),hy+.011+h*sin(a),hz+.115+w*cos(a),x];
   // Tear duct and asymmetrical almond-shaped lids fitted around the globe.
   face(head,0x36231c,s*.081,-.005,.143,.007,.004,.016,14);
   part(1,()=>{
     face(eye,0x241610,s*.089,.012,.114,.0205,.019,.028,26);
     face(eye,0x523825,s*.098,.012,.117,.014,.0157,.019,24);
     face(eye,0x080708,s*.103,.013,.118,.0105,.011,.016,21);
     face(eye,0xe7e6d8,s*.1125,.021,.125,.0024,.0026,.0025,10);
   });
   for(const dir of [-1,1]){
     const curve=[];
     for(let i=0;i<=16;i++){
       const a=dir*PI*i/16;
       const p=orbital(a,.001+(dir>0?.0055:.0044)*sin(PI*i/16),.029,.015);
       p[0]=s*(.099+.008*sin(a)**2-.009*cos(a));
       curve.push(p);
     }
     tube(head,dir>0?0x201610:0x42332b,curve,10);
   }
   for(let j=0;j<9;j++){
     const a=PI*(j+1)/11,x=.1+.008*sin(a)**2-.009*cos(a),y=.014+.016*sin(a),z=.115+.03*cos(a);
     tube(eye,0x211911,[[x*s,hy+y,hz+z,.00079],[(x+.007)*s,hy+y+.001,hz+z,.00058],[(x+.011)*s,hy+y+.008,hz+z-.003,0]],4);
   }
   const e=ears.find(p=>p.s===s).e;
   const ear=(s0,h,r)=>[e.x+s*s0,e.y+h,e.z-.037*h/.19,r,r*.44];
   tube(e,(j,side)=>side<-.14?0x46332a:j>5?0x4b3223:0x8e6c48,
     [ear(0,-.026,.009),ear(0,0,.023),ear(.003,.053,.046),ear(.004,.106,.058),ear(.003,.141,.05),ear(.002,.17,.034),ear(.001,.193,.016),ear(0,.211,0)],23);
   part(2,()=>{
     const cavity=(y,w,q)=>[e.x,e.y+y,e.z+q-.037*y/.19,w,.009];
     tube(e,(k,u,v)=>abs(v)>.69?0xd1b698:k<3?0x795241:0xb78371,
       [cavity(.01,.003,.003),cavity(.031,.018,.01),cavity(.075,.035,.018),cavity(.105,.041,.021),
        cavity(.137,.036,.017),cavity(.162,.022,.012),cavity(.18,0,.009)],18);
   });
   if(buck)antlers(s);
 }
 tube(tail,(k,s,t)=>t<-.43?0xf7e5c2:0x896444,
   [[0,1.037,-.692,.023,.021],[0,.996,-.736,.051,.046],[0,.951,-.742,.048,.046],
    [0,.916,-.743,.042,.038,tail,tip,.29],[0,.892,-.74,.027,.027,tail,tip,.66],[0,.86,-.739,.009,.009,tip]],22);
 part(4,()=>{
   for(const {front,s,f} of legs){
     const x=f.x,z=f.z;
     for(const side of [-1,1]){
       const shape=[[-.042,.043,0,.001],[-.03,.039,.015,.025],[-.01,.033,.018,.031],
                    [.013,.028,.019,.028],[.042,.021,.017,.021],[.066,.016,.013,.015],[.079,.013,.007,.009],[.082,.009,0,0]];
       tube(f,(k,c)=>c<-.4?0x211816:k<3?0x3e3128:0x29221d,
         shape.map(([off,y,w,h])=>[x+side*(w+.002),y,z+off,w,h]),16);
       egg(f,0x514036,x+side*.018,.116,z-.039,.009,.017,.009,10);
     }
   }
 });
 function antlers(s){
   const size=.869+random()*.148+.043*s;
   const spread=.904+.219*random()+s*.057;
   const lean=.145*s+random()*.105-.056;
   const main=[[.051,.068,.035,.032],[.064,.122,.038,.032],[.069,.154,.028,.032],[.112,.244,-.021,.028],
    [.164,.319,-.104,.026],[.219,.409,-.165,.025],[.281,.478,-.192,.021],[.331,.565,-.21,.017],
    [.352,.63,-.236,.012],[.363,.691,-.288,.007],[.364,.751,-.31,0]];
   const tine=(path,primary=false)=>{
     const strand=[];
     for(let i=0;i<path.length-1;i++){
       const u=path[Math.max(0,i-1)],p=path[i],q=path[i+1],v=path[Math.min(path.length-1,i+2)];
       for(let j=0;j<5;j++){
         const t=j*.2;
         const xyz=[0,1,2].map(k=>p[k]+(q[k]-p[k])*t*t*(3-2*t)+.5*t*(1-t)*((q[k]-u[k])*(1-t)-(v[k]-p[k])*t));
         const rad=mix(p[3],q[3],t)*(1+.026*sin(29*xyz[1])+random()*.074);
         strand.push([...xyz,rad]);
       }
     }
     strand.push(path[path.length-1]);
     const keel=Array.from({length:22},()=>random()*.48+.52);
     tube(head,(k,l,m,j)=>{
       const t=k/(strand.length-1);
       return [0x583b26,0xe6cca2,unit(.21*keel[j]+smooth((t-.56)/.43)*.8-.126*(j%3===0)+.025*l)];
     },strand.map(([x,y,z,w])=>[s*x*spread,hy+.067+(y-.067)*size,hz+z*size+lean*(y-.1),w*1.045]),22,.106);
     if(primary)for(let j=0;j<14;j++){
       const a=j*2.399963,curve=[];
       for(const [x,y,z,r] of strand.slice(1,33)){
         const rr=r*.982;
         curve.push([s*(x*spread+rr*cos(a)),hy+.067+(y-.067)*size+.37*rr*sin(a),hz+z*size+rr*sin(a)+lean*(y-.1),.0013+random()*.0012]);
       }
       tube(head,0x8e6542,curve,5);
     }
   };
   part(3,()=>{
     tine(main,true);
     tine([[.067,.139,.027,.023],[.075,.168,.087,.019],[.089,.186,.139,.016],[.091,.231,.202,.011],[.076,.286,.243,.005],[.061,.342,.254,0]]);
     tine([[.11,.235,-.024,.02],[.125,.284,.031,.017],[.139,.355,.082,.012],[.132,.411,.118,.006],[.116,.454,.119,0]]);
     tine([[.207,.392,-.164,.021],[.222,.421,-.117,.018],[.234,.464,-.069,.014],[.242,.53,-.004,.011],[.234,.592,.041,.006],[.214,.643,.056,0]]);
     tine([[.289,.488,-.194,.017],[.312,.556,-.153,.014],[.323,.61,-.101,.012],[.322,.667,-.067,.008],[.301,.737,-.039,0]]);
     tine([[.331,.565,-.21,.016],[.355,.63,-.173,.011],[.362,.713,-.134,.008],[.373,.802,-.117,0]]);
     if(random()>.3)tine([[.33,.56,-.21,.017],[.37,.577,-.218,.014],[.408,.601,-.237,.009],[.462,.652,-.27,0]]);
     for(let j=0;j<28;j++){
       const a=tau*j/28;
       face(head,0x8d6747,s*.066*spread+.031*cos(a),.067+.063*size+random()*.009,.037*size+.03*sin(a),.007,.006+random()*.009,.006,8);
     }
   });
 }
}
