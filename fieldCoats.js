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
  const rust=pigment(0x974623),honey=pigment(0xc9915a),ash=pigment(0x736355);
  const tawny=pigment(0xbe894c),bone=pigment(0xd8c8b2);
  const male=cfg.variant==='male';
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
    const target=small?(front?.124:.162):boar?.144:.154;
    const reach=small?.181:boar?.16:.18;
    const sideWeight=small?ramp((x-.126)*4.82):ramp((x-.028)*10);
    const upper=sideWeight*ramp((target+reach-axis)/reach)*ramp((.929-y)*3.16);
    const bottom=ramp((x-(small?.037:.008))*15)*ramp((target+.067-axis)/.089);
    const core=ramp(((small?.277:boar?.487:.654)-y)*5.45);
    const limb=upper*(1-core)+core*bottom;
    const t=((Y-ny)*(hy-ny)+(Z-nz)*(hz-nz))/neck2;
    const cervical=ramp((t+.064)*1.99)*ramp((z-nz/H+.208)*5.8);
    const headWeight=ramp((t-.574)*2.63);
    let a=body,b=body,f=0,third=0;
    // On the two small species the forearms fold completely away from
    // the belly when upright. Roll the fused lower edge back into the
    // brisket and use a separate skinned forearm for this full motion.
    if(limb>0&&!(small&&front)){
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
    // Broken guard bands follow the shoulder ridge, flanks and rump.
    const back=bell((x+.131*ripple)/.09)*ramp((y-.773)*6);
    const shoulderFold=bell((z-.361-.21*(1-y))/.084,(y-.771)/.218);
    const haunch=bell((z+.445)/.173,(y-.762)/.205);
    const belly=ramp((.699+.039*cos(z*7)+ripple-y)*6.4)*ramp((y-.26)*6.9);
    const face=(Z-hz)/L,v=(Y-hy+drop*unit((face-.32)*1.6))/L;
    const socket=bell((face-.378)/.152,(v-.051)/.095);
    const orb=bell((face-.377)/.086,(v-.052)/.065);
    const bridge=bell((face-.603)/.243,(v-.054)/.166);
    const crown=bell((face-.216)/.239,(v-.22)/.183);
    const chest=ramp((z-.244)*4.2)*ramp((ny/H+.251-y-.268*z+ripple)*6.5)*(1-headWeight)*(1-.83*limb);
    lay(dark,.73*ramp((y-.744+ripple)*4)*bell(z*1.34));
    lay(light,belly*(1-limb)*.43);
    lay(ebony,(.14*shoulderFold+.23*back+.07*haunch)*(1-headWeight));
    const chin=bell((face-.474)/.511,(v+.216-.091*face)/.164);
    const cheek=bell((face-.137)/.254,(v+.165)/.136);
    const liner=bell((face-.512)/.198,(v-.014+.38*(face-.361))/.042);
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
      lay(white,.59*ramp((face-.724)*8));
      lay(ash,.376*bell((face-.479)/.19,(v+.20)/.058));
      lay(coal,.59*liner+.531*bell((face-.266)/.213,(v-.046)/.081));
      lay(honey,.391*bell((face-.363)/.152,(v-.138)/.044));
      lay(ash,.31*chin+.23*cheek);
    }else if(fox){
      lay(rust,.47*haunch+.26*shoulderFold+.32*back);
      lay(ash,.48*bell((z+.223)/.42,(y-.956)/.122));
      lay(honey,.17*(1-headWeight)*ramp((x-.15)*9));
      lay(light,ramp((.621-y+.39*ripple)*18)*(1-limb));
      lay(light,.83*chest);
      lay(ebony,limb*ramp((.68-y+ripple)*6.6));
      lay(coal,ramp((.53-y+ripple)*17)*limb);
      lay(white,headWeight*ramp((-.011-v-.157*face+.38*ripple)*14));
      lay(bone,.982*cheek+.673*chin);
      lay(rust,.41*crown+.47*bridge);
      lay(ebony,socket*.89+.69*orb+.803*liner);
      lay(dark,.66*crown);
      lay(white,.67*bell((face-.36)/.149,(v-.157)/.058));
      lay(coal,.323*bridge);lay(ebony,ramp((face-.862)*8));
    }else if(boar){
      lay(ebony,.62*ramp((y-.82)*6.8));
      lay(ash,.478*bell((z-.416)/.398,(y-.777)/.255));
      lay(coal,.382*haunch+.45*chest);
      lay(ebony,.439*liner+.373*chin);
      lay(brass,.473*bell((face-.492)/.331,(v+.086)/.108));
      lay(ebony,.51*limb+.4*chest);
      lay(brass,headWeight*(.24+.32*bridge));lay(ebony,.92*orb);
      lay(pink,ramp((face-.777)*6)*.75);
      if(young){
        const stripe=cos(y*37-3.66*z+.43*sin(z*11)+.68*sin(z*5+X*6)+ripple*5.67);
        const mantle=ramp((.63-abs(z))*8)*ramp((y-.42)*12);
        lay(tawny,.61*mantle);
        lay(coal,.58*mantle*ramp((-stripe+.126)*2.07));
        lay(honey,.68*mantle*ramp((stripe+.166)*1.93));
        lay(bone,.341*mantle*ramp((stripe-.37)*2.22));
      }
    }else{
      lay(light,.65*belly+.96*chest);
      lay(white,ramp((.364-y)*8)*limb*.67);
      lay(white,headWeight*ramp((-.052-v+.25*ripple)*12));
      lay(white,.84*socket);lay(dark,orb);
      lay(ebony,.332*crown+.41*bridge);lay(white,.58*ramp((face-.771)*12));
      lay(ebony,.34*liner);
      lay(bone,.324*chin);
      if(rabbit){
        lay(coal,.42*bell((face-.213)/.127,(v+.146)/.128));
        lay(ash,.34*bell(z*1.42,(y-.883)/.226));
        lay(honey,.23*haunch);
        lay(bone,.61*bell((face-.387)/.187,(v-.184)/.054));
      }else{
        lay(rust,.47*shoulderFold+.23*haunch);
        lay(honey,.358*bell(z*1.18,(y-.798)/.133));
        lay(bone,.76*ramp((.582-y+ripple)*8)*(1-limb));
      }
    }
    const nap=.066*sin(117*z+77*y+1.57*sin(X*36)+cos(151*y+31*z))+.053*cos(93*y+22*z+sin(94*X));
    const brightness=(.809+.055*sin(8*z+seed)+.035*cos(16*y+z*11)+nap)*
      (1-.14*ramp((.773-y)*12)*ramp((y-.41)*6));
    // Narrow kits, broader adult shoulders and a lean fox waist. Leave
    // skull, foot and tail attachment points in the original bind pose.
    const trunk=(1-limb)*(1-headWeight)*ramp((.69-z)*4);
    const flankWidth=young?-.131:male?.056:boar?-.034:-.048;
    const ruff=fox?.073*bell((face-.104)/.216,(v+.147)/.194):0;
    const cheekVolume=(small?.04:.052)*bell((face-.249)/.181,(v+.052)/.098);
    const ridge=.069*bell((face-.368)/.131,(v-.148+.263*(face-.373))/.052);
    const jawPad=goat?.091*bell((face-.437)/.203,(v+.173)/.159):0;
    const barrel=1+trunk*(flankWidth+(boar&&male?.117*shoulderFold:0))+ruff+cheekVolume+ridge+jawPad;
    const tuck=fox?.052*H*bell((z+.111)/.319,(y-.489)/.234):0;
    const hump=boar&&!young?.048*H*back*bell((z-.294)/.359):0;
    const snout=boar?.009*L*sin(face*112)*bell((face-.81)/.083,(v-.087)/.11):0;
    const rounded=small?.048*L*bell((face-.578)/.166,(v-.244)/.214):0;
    const skullShape=boar?.059*L*bell((face-.165)/.295,(v-.284)/.181):0;
    const brisket=small&&front?H*.914*max(0,.247-y)*ramp(z*4.1):0;
    pos.push(X*barrel,Y+tuck+hump+snout+rounded-skullShape+brisket,Z);rgb.push(C[0]*brightness,C[1]*brightness,C[2]*brightness);
    skin.push(a.id,b.id,body.id,0);weight.push((1-third)*(1-f),(1-third)*f,third,0);
  }
  for(const i of faces)idx.push(i+first);
}
