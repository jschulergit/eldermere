// Five more continuous bind-space surfaces, with individual facial masks,
// patterns, bone blends and different distributions of guard hairs.
import * as T from 'three';

const name='fauna.bin';
const scans={};
if(typeof document!=='undefined'){
  const raw=await (await fetch('assets/'+name)).arrayBuffer();
  let offset=0;
  for(const key of ['goat','fox','rabbit','boar','squirrel']){
    const [verts,count]=new Uint32Array(raw,offset,2);
    const points=new Float32Array(raw,offset+=8,3*verts);
    const faces=new Uint32Array(raw,offset+=12*verts,3*count);
    offset+=count*12;
    scans[key]={points,faces};
  }
}
export const hasCoat=species=>!!scans[species];

const {sin,cos,abs,min,max,exp}=Math;
const unit=v=>min(1,max(0,v));
const ramp=v=>{const t=unit(v);return t*t*(3-2*t);};
const bell=(x,y=0)=>exp(-x*x-y*y);
export function fieldCoat(cfg,paint){
  const {species,H,legs,ny,nz,hy,hz,seed,head,neck,body,idx,skin,weight,rgb,pos,types,young}=cfg;
  const {hip,shoulder,coat,belly,dorsal,L,drop,pattern,mark}=paint;
  const {points,faces}=scans[species],first=pos.length/3;
  const fox=species==='fox',goat=species==='goat',boar=species==='boar',rabbit=species==='rabbit',small=rabbit||species==='squirrel';
  const pigment=hex=>new T.Color(hex).toArray();
  const base=pigment(coat),light=pigment(belly),dark=pigment(dorsal),patch=pigment(mark);
  const ebony=pigment(0x241a18),white=pigment(0xd9c6a5),coal=pigment(0x443126);
  const brass=pigment(0x998064),pink=pigment(0xb78769);
  const C=[0,0,0],neck2=(hy-ny)**2+(hz-nz)**2;
  const lay=(paint,coverage)=>{
    const f=unit(coverage);
    for(let i=0;i<3;i++)C[i]+=(paint[i]-C[i])*f;
  };
  for(let i=0;i<points.length;i+=3){
    const X=points[i],Y=points[i+1],Z=points[i+2],x=abs(X)/H,y=Y/H,z=Z/H;
    const side=X<0?0:1,front=Z>0,leg=legs[(front?2:0)+side];
    const flank=front?shoulder/H:-hip/H;
    const axis=abs(abs(z)-flank);
    const target=small?.264:boar?.144:.154;
    const reach=small?.319:boar?.16:.18;
    const sideWeight=ramp((x-.028)*10);
    const upper=sideWeight*ramp((target+reach-axis)/reach)*ramp((.929-y)*3.16);
    const bottom=ramp((x-.008)*21)*ramp((target+.067-axis)/.089);
    const core=ramp(((small?.428:boar?.487:.654)-y)*5.45);
    const limb=upper*(1-core)+core*bottom;
    const t=((Y-ny)*(hy-ny)+(Z-nz)*(hz-nz))/neck2;
    const cervical=ramp((t+.064)*1.99)*ramp((z-nz/H+.208)*5.8);
    const headWeight=ramp((t-.574)*2.63);
    let a=body,b=body,f=0,third=0;
    if(limb>0){
      third=1-limb;
      if(y>.502){a=leg.c;b=leg.k;f=ramp((.692-y)/.19);}
      else if(y>.274){a=leg.k;b=leg.h;f=(.502-y)/.228;}
      else {a=leg.h;b=leg.f;f=unit((.274-y)/(small?.13:.191));}
      if(small&&!front){
        // Compact haunch turns around the stifle and narrows at the heel.
        if(y>.291){
          a=leg.c;b=leg.k;f=ramp((.609-y)/.318);
          third=max(third,1-ramp((.414-axis)/.161));
        }else{
          a=leg.k;b=leg.f;f=ramp((.291-y)/.142);
          third=max(third,1-ramp((.384-axis)/.202));
        }
      }
    }
    if(cervical>0){
      if(headWeight>0){a=neck;b=head;f=headWeight;}
      else{a=body;b=neck;f=cervical;}
      third=0;
    }
    C[0]=base[0];C[1]=base[1];C[2]=base[2];
    const ripple=.018*sin(y*34+z*9+.5*sin(17*z+seed))+.01*cos(42*z+19*X)+.041*sin(13*y)*cos(z*8);
    const belly=ramp((.699+.039*cos(z*7)+ripple-y)*6.4)*ramp((y-.26)*6.9);
    const face=(Z-hz)/L,v=(Y-hy+drop*unit((face-.32)*1.6))/L;
    const socket=bell((face-.378)/.152,(v-.051)/.095);
    const orb=bell((face-.377)/.086,(v-.052)/.065);
    const bridge=bell((face-.603)/.243,(v-.054)/.166);
    const crown=bell((face-.216)/.239,(v-.22)/.183);
    const chest=ramp((z-.244)*4.2)*ramp((ny/H+.251-y-.268*z+ripple)*6.5)*(1-headWeight)*(1-.83*limb);
    lay(dark,.73*ramp((y-.744+ripple)*4)*bell(z*1.34));
    lay(light,belly*(1-limb)*.43);
    if(goat){
      const band=z+.081*sin(13*y+X*4)+.064*side+ripple;
      const pied=pattern===1?ramp((-.16-band)*18):pattern===2?ramp((band+.12)*18)*ramp((.29-band)*19):
        pattern===3?ramp((.19-band)*18)*ramp((.87-y)*12):pattern===4?ramp((band-.28)*18):
        pattern===5?ramp((.79-y)*13)*ramp((.183-abs(band-.094))*25):0;
      lay(patch,pied*(1-headWeight));
      lay(dark,.31*chest);lay(white,.21*belly*(1-limb));
      lay(ebony,.53*limb*ramp((.619-y)*6.7));
      lay(white,limb*ramp((.319+ripple-y)*32)*(pattern%2));
      lay(brass,.39*headWeight);
      lay(dark,.89*socket);
      lay(ebony,.79*orb+.42*bridge);
      lay(light,headWeight*ramp((.113-abs(X)/L+.28*ripple)*17)*ramp((v+.03)*14));
      lay(white,.83*ramp((face-.724)*8));
    }else if(fox){
      lay(light,ramp((.622-y+ripple)*18)*(1-limb));
      lay(light,.62*chest);
      lay(ebony,limb*ramp((.68-y+ripple)*6.6));
      lay(coal,ramp((.53-y+ripple)*17)*limb);
      lay(white,headWeight*ramp((-.015-v-.28*face+.46*ripple)*13));
      lay(ebony,socket*.89+.69*orb);
      lay(dark,.66*crown);
      lay(white,.65*bell((face-.36)/.149,(v-.157)/.048));
      lay(coal,.48*bridge);lay(ebony,ramp((face-.852)*8));
    }else if(boar){
      lay(ebony,.48*ramp((y-.82)*6.8));
      lay(ebony,.51*limb+.4*chest);
      lay(brass,headWeight*(.24+.32*bridge));lay(ebony,.92*orb);
      lay(pink,ramp((face-.777)*6)*.75);
      if(young)lay(white,.61*bell(z*1.6)*ramp((y-.529)*13)*ramp((cos(y*41+z*2+.34*sin(z*16))-.001)*2.41));
    }else{
      lay(light,.65*belly+.96*chest);
      lay(white,ramp((.364-y)*8)*limb*.67);
      lay(white,headWeight*ramp((-.052-v+.25*ripple)*12));
      lay(white,.84*socket);lay(dark,orb);
      lay(ebony,.332*crown+.41*bridge);lay(white,.58*ramp((face-.771)*12));
      if(rabbit)lay(coal,.38*bell((face-.213)/.127,(v+.146)/.128));
    }
    const brightness=(.822+.055*sin(8*z+seed)+.035*cos(16*y+z*11)+.067*sin(52*z+91*y))*
      (1-.14*ramp((.773-y)*12)*ramp((y-.41)*6));
    pos.push(X,Y,Z);rgb.push(C[0]*brightness,C[1]*brightness,C[2]*brightness);
    skin.push(a.id,b.id,body.id,0);weight.push((1-third)*(1-f),(1-third)*f,third,0);
  }
  for(const i of faces)idx.push(i+first);
}
