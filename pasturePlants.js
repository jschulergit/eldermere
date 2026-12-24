import * as T from 'three';

const {sin,cos,PI,sqrt,pow}=Math,TAU=PI*2;
export function stream(seed){
  let v=seed|0;
  return ()=>((v=Math.imul(1664525,v)+1013904223>>>0)/4294967296);
}

// Mature height, blade width in mm, natural arch, ripeness, seed habit.
// Each habitat supports several visibly different grasses at once.
export const grasses=[
  ['Sheep fescue',.39,3.7,1.05,.43,0],
  ['Quaking grass',.60,5.4,.91,.59,1],
  ['Sweet vernal grass',.58,5.2,.70,.65,2],
  ['Tall oat grass',.94,7.4,.88,.81,1],
  ['Velvet bent',.56,4.2,1.15,.72,0],
  ['Crested dog’s tail',.65,5.1,.91,.64,2],
  ['Timothy',.91,7.8,.87,.51,2],
  ['Meadow foxtail',.86,7.4,.96,.74,2],
  ['Wild barley',.82,6.2,.85,.80,3],
  ['Wood brome',.73,7.8,1.17,.35,1],
  ['Yellow oat grass',.76,5.9,.76,.92,1],
  ['Purple moor grass',1.03,8.4,.76,.32,0],
  ['Soft brome',.63,6.2,1.1,.68,1],
  ['Tufted hairgrass',.90,4.3,1.34,.61,0],
  ['Red fescue',.55,3.6,.79,.67,0],
  ['Meadow barley',.79,6.5,.74,.79,3],
  ['Cocksfoot',1.0,8.8,1.1,.59,1],
  ['Wavy hairgrass',.52,3.2,1.33,.48,0],
  ['Meadow ryegrass',.58,5.9,.57,.43,3],
  ['Tor grass',.73,6.8,1.04,.43,3],
  ['Sweetgrass',.84,7.9,.93,.37,0],
  ['Wood meadow grass',.66,6.4,1.16,.31,0],
  ['False brome',.77,8.1,1.23,.27,1],
  ['Wood millet',.91,7.1,.82,.46,0]
];

// Height, floral habit, ray/floret count, diameter in cm, pigment,
// pollen, cup depth and colour at the throat. Carrot and yarrow are
// wind-coherent compound umbels, distinct from single discs and bells.
export const flowers=[
  ['Wild carrot',.96,1,5,15,0xfff8e5,0xfcebc1,.12,0xe1d4a8],
  ['Cow parsley',.99,1,5,13,0xfffefa,0xfff0b4,.18,0xffefe3],
  ['Yarrow',.83,1,5,11,0xfffaf0,0xd4a458,.03,0xffeccc],
  ['Oxeye',.79,0,19,8,0xfffcf2,0xf6a41e,.02,0xffe397],
  ['Scentless mayweed',.71,0,16,5.5,0xfffee9,0xffba13,-.21,0xfffaaf],
  ['Musk mallow',.91,0,5,9.3,0xffcfe6,0xffdda8,.36,0xad5a89],
  ['Meadow cranesbill',.81,0,5,7.6,0xcaafef,0xe4b06b,.24,0x7049af],
  ['Ragged robin',.70,0,14,6.4,0xf399b0,0xb05a7c,.32,0xe87596],
  ['White campion',.93,0,5,6.2,0xfffdee,0xe8bd6d,.04,0xffecbb],
  ['Red campion',.79,0,5,5.7,0xff86bc,0xffefa8,.19,0xcd4784],
  ['Wild flax',.71,0,5,5.9,0x98c5ff,0xffd473,.22,0x725dd9],
  ['Field scabious',.88,2,12,7.8,0xc1b0e7,0x735599,.61,0x976eb1],
  ['Spear thistle',.99,2,18,7.4,0xab699b,0xea91d3,.82,0x7b3357],
  ['Greater knapweed',.88,2,19,6.4,0xe29fcb,0xbd5fa4,.44,0xce698d],
  ['Meadow hawkweed',.72,0,22,6.4,0xffe84c,0xc27115,.1,0xdf9e12],
  ['Corn marigold',.78,0,14,8.2,0xffd91a,0xd69306,.24,0xf3b117],
  ['Bird’s-foot trefoil',.43,2,4,5,0xffd829,0xdf8124,.59,0xd67c12],
  ['Lady’s bedstraw',.84,1,4,8,0xffeb81,0xd5a62a,.23,0xf3bc0f],
  ['Red clover',.49,2,11,5.4,0xe696b5,0xf9b9c4,.66,0x9e5064],
  ['Wild chicory',.86,0,15,7.1,0x9daffc,0xd4d9fd,.27,0x6f60c3],
  ['Wood anemone',.38,0,6,6.5,0xfff9f7,0xffdb33,.27,0xf2c4cd],
  ['Wood sorrel',.33,0,5,5,0xfff9ea,0xf2ba08,.6,0xb2588a],
  ['Devil’s-bit scabious',.89,2,13,6,0x999add,0x6c6eb6,.68,0xa289dc],
  ['Meadowsweet',1.04,1,5,16,0xfff3d0,0xe8d8a1,.30,0xffefbc],
  ['Marsh mallow',1.06,0,5,9,0xffdfeb,0x763052,.35,0xb87096],
  ['Common fleabane',.68,0,20,6.3,0xfacc16,0xe4910e,.18,0xfec615],
  ['Lady’s smock',.55,0,4,5,0xf8ebf4,0xf6da63,.18,0xc693c9],
  ['White bedstraw',.73,1,4,8,0xfff9ec,0xfcf7ca,.16,0xf9efd0],
  ['Harebell',.55,3,5,4.1,0xb7b1ed,0x68549b,.82,0x6951bb],
  ['Clustered bellflower',.68,3,5,5.4,0xaa8dda,0x694182,.96,0x452c87],
  ['Autumn hawkbit',.53,0,15,5,0xffe378,0xe09b1e,.24,0xf2b927],
  ['Dwarf thistle',.43,2,22,6,0xb45189,0xa33b88,.38,0x782f6c],
  ['Corn poppy',.82,4,4,9.8,0xf53a21,0x28201e,.41,0x491326],
  ['Foxglove',1.24,5,5,5.5,0xda74ad,0xffebb4,.76,0x85264a],
  ['Yellow flag iris',1.07,6,3,11,0xffe552,0xcb8024,.45,0x93510a],
  ['Sea thrift',.48,7,5,6.3,0xf9b5cc,0xfddfa3,.3,0xc46197]
];

function geometry(){
  const P=[],C=[],N=[],W=[],I=[];
  const vertex=(x,y,z,nx,nz,rgb,tip,w,wx=0,wz=0)=>{
    const k=P.length/3;
    P.push(x,y,z);N.push(nx,1,nz);C.push(...rgb);W.push(tip,w,wx,wz);
    return k;
  };
  const tri=(a,b,c)=>I.push(a,b,c);
  const strip=(a,b)=>I.push(a,a+1,b,b,a+1,b+1);
  function finish(){
    const g=new T.InstancedBufferGeometry();
    g.setIndex(I);
    for(const [name,data,n] of [['position',P,3],['normal',N,3],['color',C,3],['rachis',W,4]])
      g.setAttribute(name,new T.Float32BufferAttribute(data,n));
    return g;
  }
  return {vertex,tri,strip,finish};
}

// Offsets from the midrib are retained separately so the GPU can twist,
// fold and widen the tips slightly as blades become smaller than a pixel.
export function sheaf(tier){
  const rand=stream(2628+tier*818);
  const {vertex,strip,tri,finish}=geometry();
  const segments=[5,4,3,2,2,2][tier],count=[14,10,8,6,5,9][tier];
  for(let k=0;k<count;k++){
    const azimuth=(k+rand())*TAU/count,c=cos(azimuth),s=sin(azimuth);
    const height=.57+.43*rand(),lean=.15+.62*rand();
    const blade=(.0018+rand()*.0018)*[1,1.24,1.88,3.5,6,1.12][tier];
    const twist=(rand()-.5)*2.7,curl=rand()*.31;
    const root=.018+rand()*[.05,.085,.15,.28,.57,.085][tier];
    const tint=.81+.4*rand();
    const straw=tier===5;
    let prev;
    for(let j=0;j<=segments;j++){
      const t=j/segments,phi=azimuth+twist*t;
      const r=root+height*lean*(.37*t+.63*t*t)+(straw?t*.33:0);
      const y=straw?.118*t+.075*sin(PI*t):height*(t+.12*sin(PI*t)-curl*t*t*t*t);
      const l=stray(t,k),x=r*c-s*l,z=r*s+c*l;
      const tip=straw?.3+.5*t:t;
      if(j===segments){
        tri(prev,prev+1,vertex(x,y,z,c*.5,s*.5,[tint*1.15,tint,.80*tint],tip,y*y));
      }else{
        const w=blade*(1.06-.66*t*t);
        for(const h of [-1,1]){
          const wx=-sin(phi)*h*w,wz=cos(phi)*h*w,f=tint*(1+.13*h);
          const v=vertex(x,y,z,c*.51-h*s*.41,s*.51+h*c*.41,[f,f,f],tip,y*y,wx,wz);
          if(h===1){if(j)strip(prev,v-1);prev=v-1;}
        }
      }
    }
    function stray(t,k){return sin(k*7+4*t)*.029*t*t;}
  }
  return finish();
}

const shade=(col,t)=>col.map(v=>v*t);
const pigment=hex=>new T.Color(hex).toArray();
const move=([x,y,z],a,r,h=0)=>[x+r*cos(a),y+h,z+r*sin(a)];
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);

function plant(){
  const {vertex,strip,tri,finish}=geometry();
  const dot=(p,col,lift=.25,nx=0,nz=0,y=p[1])=>vertex(...p,nx,nz,col,lift,y*y);
  function stem(p,q,r,c,d=c,segments=3){
    const a=2.4*p[1]+q[0]*13+q[1]*7;
    const delta=[r*cos(a),0,r*sin(a)];
    for(let j=0;j<2;j++){
      const h=j?[-delta[2],0,delta[0]]:delta;
      let prev;
      for(let i=0;i<=segments;i++){
        const t=i/segments,center=lerp(p,q,t),f=1-.34*t;
        const color=lerp(c,d,t);
        let k;
        for(const side of [-1,1])k=dot(center.map((v,i)=>v+side*f*h[i]),shade(color,1+.19*side),center[1],h[0]/r,h[2]/r);
        if(i)strip(prev,k-1);
        prev=k-1;
      }
    }
  }
  function blade(base,angle,len,width,dy,bulge,lo,hi,bendY,parts=4){
    let prev;
    for(let j=0;j<=parts;j++){
      const t=j/parts,r=sin(PI*t),h=dy*t+bulge*r;
      const p=move(base,angle,len*t,h);
      const center=dot(p,shade(lerp(lo,hi,t),1.12),.95,.43*cos(angle),.43*sin(angle),bendY);
      if(j===0||j===parts){
        if(j){tri(prev,prev+1,center);tri(prev,center,prev+2);}
        prev=center;continue;
      }
      for(const k of [-1,1]){
        const u=angle+k*PI*.5,w=width*pow(r,.52);
        dot(move(p,u,w,-w*.233),shade(lerp(lo,hi,t),.91+.08*k),.95,.62*cos(u),.62*sin(u),bendY);
      }
      if(j===1){tri(prev,center,center+1);tri(prev,center+2,center);}
      else{
        tri(prev,center,center+1);tri(prev,center+1,prev+1);
        tri(prev,prev+2,center+2);tri(prev,center+2,center);
      }
      prev=center;
    }
  }
  return {dot,tri,stem,blade,finish};
}

export function seedhead(style){
  const {dot,tri,stem,blade,finish}=plant(),rand=stream(31032+style*71);
  const stalk=pigment(0x95813f),base=pigment(0x615a23),oat=pigment(0xc49347),awn=pigment(0xffde95);
  const p=[.05,.77,.04],top=[.09,1.08,.08];
  stem([0,0,0],p,.0034,base,stalk,4);
  stem(p,top,.0023,stalk,oat,2);
  for(let i=0;i<4;i++){
    const y=.21+i*.159;
    blade(lerp([0,0,0],p,y),i*2.4,.18,.008,.052,.08,base,stalk,undefined);
  }
  const n=[16,11,18,14][style];
  for(let i=0;i<n;i++){
    const a=2.4*i+rand()*.46,t=i/n;
    const origin=lerp(p,top,t);
    if(style<2){
      const length=(1-t)*(.08+.045*rand())+.018;
      const off=move(origin,a,length,length*(style===0?.91:.59));
      stem(origin,off,.0016,stalk,oat,1);
      for(let j=0;j<(style?1:3);j++){
        const q=lerp(origin,off,1-j*.29);
        const u=move(q,a+(j-1)*.72,style?.016:.015,style?-.059:.033);
        const l=dot(move(q,a+PI*.5,style?.008:.0033,.002),oat,.91,0,.5);
        dot(move(q,a-PI*.5,style?.008:.0033,-.001),awn,1,.47,0);
        tri(l,l+1,dot(u,awn,1));
        if(style)tri(l,l+1,dot(move(u,a,.02,-.049),stalk));
      }
    }else{
      const taper=.66+.34*sin(PI*t);
      const r=(style===2?.013:.022)*taper;
      const h=style===2?.044:.054;
      blade(origin,a,r,.004,h,.006,oat,awn,undefined,2);
      if(style===3){
        const mid=move(origin,a,r,h),end=move(mid,a,.038,.105);
        tri(dot(move(origin,a+PI*.5,.002),oat,1),dot(mid,awn,1),dot(end,awn,1));
      }
    }
  }
  return finish();
}
// Preserve the matching pressure and wind weight on each flower's stem,
// disc and ray florets. Petals retain a central vein and drooping outer edge.
export function flower(i){
  const [,H,kind,count,size,tint,disk,cup,throat]=flowers[i];
  const {dot,tri,stem,blade,finish}=plant();
  const rnd=stream(393619+i*791),lo=pigment(throat),hi=pigment(tint),heart=pigment(disk);
  const green=pigment(0x778732),dark=pigment(0x435119),hue=pigment(0x839845),base=[0,0,0];
  const p=[.105,.92,.051],join=lerp(base,p,.76);
  stem(base,join,.0054,dark,green,4);
  stem(join,p,.0033,green,hue,2);
  // Regional species have distinct silhouettes even before the flowers
  // open. Keep the leading bloom at p for the nectar flight endpoints.
  if(kind===4){
    for(let j=0;j<5;j++){
      const r=lerp(base,p,.16+j*.093),a=2.4*j;
      const end=move(r,a,.14,.094);
      stem(r,end,.0019,dark,green,1);
      for(let b=-2;b<=2;b++){
        blade(lerp(r,end,.29+.16*Math.abs(b)),a+b*.64,.081,.016,.029,.028,dark,hue,undefined,3);
      }
    }
    // Broad, slightly crimped overlapping petals, a black basal blotch
    // and a central ring of folded stamens.
    for(let j=0;j<2;j++){
      const q=j?move(p,3.3,.16,-.077):p;
      if(j)stem(join,q,.0024,green,hue,2);
      const r=.005*size*(j?.83:1),y=q[1];
      for(let k=0;k<4;k++){
        const a=1.57*k+2.7*j+.13*rnd();
        let prev;
        for(let v=0;v<=8;v++){
          const u=(v-4)/4,t=a+u*.96,R=r*(1-.19*u*u);
          const lift=R*(cup+.34*sin(t*2.1+j)+.1*sin(v*4.1));
          const low=dot(move(q,t,.15*R,.001),lo,1,0,0,y);
          dot(move(q,t,.58*R,.26*lift),shade(hi,.71+.18*rnd()),1,-.51*cos(t),-.51*sin(t),y);
          dot(move(q,t,R,lift),shade(hi,.9+.2*rnd()),1,.52*cos(t),.52*sin(t),y);
          if(v)for(let d=0;d<2;d++){
            tri(prev+d,prev+1+d,low+d);tri(low+d,prev+1+d,low+1+d);
          }
          prev=low;
        }
      }
      for(let k=0;k<13;k++){
        const a=k*TAU/13,t=move(q,a,r*.21,r*.24);
        tri(dot(q,heart,1),dot(t,heart,1),dot(move(q,a+.5,r*.21,r*.24),heart,1));
        tri(dot(move(q,a,r*.32,r*.27),heart,1),dot(t,heart,1),dot(move(t,a+.71,.007),heart,1));
      }
    }
  }else if(kind===5){
    for(let j=0;j<9;j++){
      const f=j/9;
      blade(lerp(base,p,.045+.42*f),2.4*j,.225-.16*f,.041-.028*f,.083,.046,dark,hue,undefined);
    }
    // A one-sided raceme of tapered tubes. The lower lip is spotted,
    // larger and curls past the bell, while the topmost buds stay closed.
    for(let j=0;j<17;j++){
      const q=lerp(p,base,.032*j),a=1.82*sin(2.4*j);
      const s=.38+.64*Math.min(1,j*.22),w=.017*s;
      const cap=move(q,a,.018*s,.006);
      stem(q,cap,.0021,dark,green,1);
      let ring;
      for(let k=0;k<=4;k++){
        const f=k/4,cen=move(cap,a,s*(.063*f-.018*f*f),-.041*s*f*f);
        const rad=w*(.29+.75*Math.sin(2.21*f));
        let first;
        for(let b=0;b<8;b++){
          const phase=TAU*b/8,u=cos(phase),v=sin(phase);
          const tip=move(move(cen,a+PI*.5,u*rad),a,v*rad*f,v*rad*(1-f*.69)-(b===4&&k===4?.011*s:0));
          const col=k===0?lo:k===4&&b>3&&b<7?pigment(0xffe1da):hi;
          const id=dot(tip,shade(col,.85+.15*v),.95,cos(a+phase),sin(a+phase),q[1]);
          first??=id;
          if(k){
            const c=(b+1)%8;
            tri(ring+b,id,ring+c);tri(id,first+c,ring+c);
          }
        }
        ring=first;
      }
      const lip=move(cap,a,.042*s,-.039*s);
      for(let v=0;v<4;v++){
        const t=move(move(lip,a,.009*s),a+PI*.5,w*(rnd()-.5)*1.23,.013*s*rnd());
        tri(dot(t,lo,1),dot(move(t,a+PI*.5,.002*s),lo,1),dot(move(t,a-PI*.5,.002*s,.003*s),lo,1));
      }
    }
  }else if(kind===6){
    // Fans of sword leaves and alternating upright standards and falls.
    for(let j=-4;j<=4;j++){
      const a=.14*j+(j<0?PI:0);
      blade(base,a,.05+.071*Math.abs(j),.024,.98-.12*Math.abs(j),.09,dark,hue,undefined,6);
    }
    for(let k=0;k<2;k++){
      const q=k?move(p,4.2,.16,-.101):p;
      if(k)stem(join,q,.0043,green,hue,3);
      for(let j=0;j<3;j++){
        const a=k+TAU*j/3;
        blade(q,a,.061,.023,-.023,.029,lo,hi,q[1],6);
        blade(q,a+.97,.025,.012,.054,.008,heart,hi,q[1],5);
        blade(q,a,.034,.006,.022,.013,heart,hi,q[1],4);
      }
    }
  }else if(kind===7){
    for(let i=0;i<12;i++)blade(base,i*2.4,.23,.009,.14,.091,dark,green,undefined,3);
    for(let i=0;i<27;i++){
      const f=Math.sqrt((i+.2)/27),a=i*2.4,top=move(p,a,.047*f,.042*(1-f*f));
      const c=dot(p,lo,1,0,0,p[1]),tip=dot(top,heart,1,0,0,p[1]);
      for(let j=0;j<5;j++){
        const t=TAU*j/5;
        const v=dot(move(top,t,.012,.005),hi,1,.41*cos(t),.41*sin(t),p[1]);
        const w=dot(move(top,t+1,.011,.006),shade(hi,.81+.19*rnd()),1,.41*cos(t),.41*sin(t),p[1]);
        tri(tip,v,w);tri(c,v,w);
      }
    }
  }
  if(kind>=4)return finish();
  const leafCount=kind===1?4:7;
  for(let j=0;j<leafCount;j++){
    const root=lerp(base,p,.11+j*.094);
    const angle=2.4*j+1.5*rnd(),h=H*.152+.026;
    if(kind===1){
      const q=move(root,angle,h,.114);
      stem(root,q,.0019,dark,green,1);
      for(let k=0;k<5;k++)blade(lerp(root,q,.27+.14*k),angle+(k%2?-1:1)*.96,.066,.008,.027,.014,dark,hue,undefined,2);
    }else if(i===5||i===6||i===24){
      for(let k=-2;k<=2;k++)blade(root,angle+k*.73,h*(1-.13*Math.abs(k)),.033,.037,.036,dark,hue,undefined,3);
    }else blade(root,angle,h*(.61+rnd()*.59),.013+rnd()*.021,.102,.074,dark,hue,undefined);
  }
  function disc(q,r,angle,tiltX,tiltZ){
    const y=q[1],center=dot(move(q,0,0,.22*r),heart,.96,0,0,y);
    const pen=kind===1?5:kind===3?9:17;
    for(let k=0;k<pen;k++){
      const a=angle+TAU*k/pen,b=a+TAU/pen;
      const low=dot(move(q,a,.29*r,.082*r),shade(heart,k%2?.83:.77),.97,cos(a),sin(a),y);
      tri(center,low,dot(move(q,b,.29*r,.082*r),heart,.97,cos(b),sin(b),y));
      if(kind!==1&&kind!==3){
        const h=r*(.22+.096*rnd());
        const v=dot(move(q,a,.175*r,.08*r),heart,1,0,0,y);
        dot(move(q,a+.32,.175*r,.08*r),heart,1,0,0,y);
        tri(v,v+1,dot(move(q,a,.18*r,h),shade(heart,1.35),1,0,0,y));
      }
    }
    for(let k=0;k<count;k++){
      const a=angle+TAU*(k+(rnd()-.5)*.099)/count;
      const length=r*(.88+rnd()*.21),w=length*Math.min(.53,2.12/count);
      const tilt=tiltX*cos(a)+tiltZ*sin(a);
      if(kind===3){
        blade(q,a,r*.61,w,-r*1.33,-.008,lo,hi,y);
      }else if(kind===2){
        for(let h=0;h<3;h++){
          const end=move(q,a,r*(1-h*.27),r*(.39+cup*.53+h*.19));
          const idx=dot(q,lo,.8,.13,-.13,y);
          dot(move(end,a-PI*.5,w*.5),shade(hi,.85),1,cos(a),sin(a),y);
          dot(move(end,a+PI*.5,w*.5),hi,1,cos(a),sin(a),y);
          tri(idx,idx+1,idx+2);
        }
      }else if(kind===1){
        const idx=dot(q,lo,.88,0,0,y);
        const end=move(q,a,length*1.12,(.12+tilt)*r);
        dot(move(end,a-PI*.5,w),shade(hi,.95),1,.2,.3,y);
        dot(move(end,a+PI*.5,w),hi,1,-.2,-.3,y);
        tri(idx,idx+1,idx+2);
      }else blade(q,a,length,w,length*(tilt+cup+.055*(rnd()-.5)),.003,lo,hi,y,5);
    }
  }
  if(kind===1){
    // Compound umbel, with finer white limblets at each twig.
    const R=.005*size;
    for(let j=0;j<14;j++){
      const a=j*2.4,t=sqrt((j+.2)/14);
      const end=move(p,a,t*R,.078+(.5-t*t)*.039);
      stem(p,end,.0014,green,hue,1);
      for(let k=0;k<4;k++){
        const v=a+k*1.57;
        const q=move(end,v,.012,.009+rnd()*.008);
        stem(end,q,.001,hue,lo,1);
        disc(q,.007+rnd()*.004,v,.12,-.17);
      }
    }
  }else{
    const sprays=kind===3?6:kind===2?2:3;
    for(let j=0;j<sprays;j++){
      const a=2.4*j+.33;
      const q=j?move(p,a,kind===3?.06:.12,-.089*j/sprays):p;
      if(j)stem(join,q,.0027,green,hue,2);
      disc(q,.005*size*(j===0?1:.7+rnd()*.29),a,(rnd()-.5)*.68,(rnd()-.5)*.88);
    }
  }
  return finish();
}
