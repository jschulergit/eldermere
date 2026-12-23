// Botanical models for the existing meadow layers. All lengths are in metres.
// Colours are specified in sRGB so separate plants can share a palette.
const {sin,cos,PI}=Math, tau=2*PI, golden=2.39996323;
const rgb=n=>[16,8,0].map(b=>(((n>>b)&255)/255)**2.2);
const shade=(a,f)=>a.map(v=>v*f);
const green=rgb(0x6e922f), blueGreen=rgb(0x689345), deep=rgb(0x324825), lime=rgb(0x9eb640);
const cream=rgb(0xfff4ce),honey=rgb(0xffb618);
const polar=(p,a,r,h)=>[p[0]+cos(a)*r,p[1]+h,p[2]+sin(a)*r];
const up=(p,h)=>[p[0],p[1]+h,p[2]];
const between=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);

function specimen(plant,radius) {
  const {point,tri,finish}=plant(radius*.59,radius);
  const dot=(p,c,nx=0,nz=0,flex=.34*p[1]*p[1])=>point(...p,nx,nz,c,-1,flex);
  function stem(p,q,r,s,c=green,tip=lime,sides=3) {
    const a=Math.atan2(q[2]-p[2],q[0]-p[0]),el=Math.atan2(Math.hypot(q[0]-p[0],q[2]-p[2]),q[1]-p[1]);
    let prev;
    for(let i=0;i<=sides;i++){
      const phi=tau*i/sides,dx=cos(phi)*cos(el)*cos(a)-sin(phi)*sin(a);
      const dz=cos(phi)*cos(el)*sin(a)+sin(phi)*cos(a),dy=-cos(phi)*sin(el);
      const id=dot([p[0]+dx*r,p[1]+dy*r,p[2]+dz*r],c,dx,dz);
      dot([q[0]+dx*s,q[1]+dy*s,q[2]+dz*s],tip,dx,dz);
      if(i){tri(prev,id,prev+1);tri(prev+1,id,id+1);}
      prev=id;
    }
  }
  // Folded blades and petals, with a ridge down the midrib.
  function blade(p,a,len,w,lift,bow,base,tip,rounded=false){
    const mid=polar(p,a,len*.54,lift*.54+bow),end=polar(p,a,len,lift);
    const n=cos(a),m=sin(a),f=.34*p[1]*p[1];
    const root=dot(p,base,n*.15,m*.15,f);
    const left=dot(polar(mid,a+PI/2,w,-w*.24),shade(tip,.76),-m*.6,n*.6,f);
    const right=dot(polar(mid,a-PI/2,w,-w*.24),shade(tip,.93),m*.6,-n*.6,f);
    const ridge=dot(mid,tip,n*.22,m*.22,f),top=dot(end,tip,n*.53,m*.53,f);
    tri(root,ridge,left);tri(root,right,ridge);
    tri(left,ridge,top);tri(right,top,ridge);
    if(rounded){
      const edge=polar(end,a,-len*.11,0);
      tri(left,top,dot(polar(edge,a+PI/2,w*.69,0),tip,-m*.28,n*.28,f));
      tri(right,dot(polar(edge,a-PI/2,w*.69,0),tip,m*.28,-n*.28,f),top);
    }
  }
  function head(p,r,h,base,top,count=6){
    const f=.34*p[1]*p[1],high=dot(up(p,h),top,0,0,f),low=dot(up(p,-h*.73),base,0,0,f);
    let rim;
    for(let i=0;i<=count;i++){
      const a=tau*i/count;
      const v=dot(polar(p,a,r,0),i%2?shade(top,.76):base,cos(a)*.64,sin(a)*.64,f);
      if(i){tri(high,v,rim);tri(low,rim,v);}
      rim=v;
    }
  }
  function floret(p,n,r,w,tilt,base,c,heart,phase=0){
    head(up(p,.005),r*.3,r*.29,shade(heart,.64),heart,8);
    for(let j=0;j<n;j++){
      const a=j*tau/n+phase;
      blade(p,a,r*(.96+.08*sin(7*j)),w,tilt+r*.29*sin(a+phase*3),r*.11,base,c,true);
    }
  }
  function rosette(p,n,len,w,c=green){
    for(let i=0;i<n;i++){
      const f=.72+.3*sin(9*i);
      blade(p,i*golden,len*f,w*f,len*(.28+.64*i/n),len*.31,deep,i%2?c:shade(c,.79));
    }
  }
  function arch(p,a,r,h,bow,width,c,steps){
    let prev;
    for(let j=0;j<=steps;j++){
      const t=j/steps,reach=r*t*(.27+.73*t);
      const mid=polar(p,a,reach,h*t+bow*sin(PI*t));
      const w=width*(1-t*t)*(.6+.4*sin(t*PI)),m=a+.44*t;
      const f=.24*t*h*h;
      const v=dot(polar(mid,m+PI/2,w,0),shade(c,.37+.54*t),cos(a)*.24-sin(m)*.39,sin(a)*.24+cos(m)*.39,f);
      dot(polar(mid,m-PI/2,w,0),shade(c,.62+.63*t),cos(a)*.24+sin(m)*.39,sin(a)*.24-cos(m)*.39,f);
      if(j){tri(prev,prev+1,v);if(j<steps)tri(v,prev+1,v+1);}
      prev=v;
    }
  }
  function spire(p,h,a,c,lavender=false){
    const mid=polar(p,a,.085,h*.62),cap=polar(mid,a,.08,h*.38);
    stem(p,mid,.008,.005,deep,blueGreen);
    stem(mid,cap,.005,.002,blueGreen,c);
    for(let i=0;i<5;i++){
      const node=between(p,mid,.18+.16*i);
      const count=lavender?2:7;
      for(let j=0;j<count;j++)blade(node,a+golden*i+j*tau/count,lavender?.07:.129,lavender?.007:.022,.07,.015,deep,lavender?rgb(0x829e89):blueGreen);
    }
    const flowers=lavender?17:44;
    for(let i=0;i<flowers;i++){
      const t=i/flowers,b=golden*i+a,k=1-.58*t*t;
      const bud=between(mid,cap,t),w=(lavender?.016:.037)*k;
      const pale=t>.83?rgb(0xdfcbff):shade(c,1.25+.22*sin(i));
      const q=polar(bud,b,w,w*.41);
      const f=.34*bud[1]*bud[1];
      const u=dot(bud,shade(c,.44),0,0,f);
      const v=dot(polar(q,b+PI/2,w*.56,0),c,-sin(b),cos(b),f);
      const l=dot(polar(q,b-PI/2,w*.56,0),c,sin(b),-cos(b),f);
      const d=dot(up(q,w*.89),pale,cos(b),sin(b),f);
      tri(u,v,d);tri(u,d,l);tri(v,l,d);tri(u,l,v);
      if(!lavender){
        const heart=dot(polar(q,b,w*.25,w*.4),i%5?rgb(0xf8caff):cream,0,0,f);
        tri(v,heart,d);tri(d,heart,l);
      }
    }
  }
  function bells(p,h,a,c,fox){
    const mid=polar(p,a,.05,h*.52),tip=polar(mid,a,fox?.14:.19,h*.48);
    rosette(p,fox?9:5,fox?.21:.128,fox?.058:.015);
    stem(p,mid,.009,.006,deep,green);stem(mid,tip,.006,.003,green,blueGreen);
    const n=fox?15:7;
    for(let i=0;i<n;i++){
      const t=i/n,b=a+sin(i*3.62)*1.58,r=(fox?.041:.023)*(1-.49*t);
      const root=between(mid,tip,t),base=polar(root,b,r*.58,.005);
      const f=.34*root[1]*root[1];
      stem(root,base,.003,.002);
      let prev,first;
      const k=fox?1.35:2.33;
      for(let j=0;j<=6;j++){
        const angle=j*tau/6,l=sin(angle),m=cos(angle);
        const lip=polar(polar(base,b,r*k,-1.65*r),b+PI/2,r*m,r*l*.76);
        const rim=polar(lip,b,r*l*.65,-r*(.18+.14*cos(j*2.1)));
        const throat=polar(polar(base,b,r*.46,-r*.54),b+PI/2,r*m*.7,r*l*.45);
        const id=dot(throat,shade(c,.47),-sin(b)*m,cos(b)*m,f);
        dot(rim,l<-.3?rgb(0xffdef1):shade(c,1.35),cos(b)*.5-sin(b)*m,sin(b)*.5+cos(b)*m,f);
        if(j){
          tri(first,prev,id);tri(prev,id,prev+1);tri(prev+1,id,id+1);
        }else first=dot(base,shade(c,.64),0,0,f);
        prev=id;
      }
    }
    head(tip,.019,.036,green,rgb(0xe1b5ec));
  }
  return {finish,dot,tri,blade,arch,stem,head,floret,rosette,spire,bells};
}

// Ellipses mark the gardens, clearings and banks painted with each species.
// Keep the existing five-metre meadow cells, wind weights and cutoffs.
const hay=[
  [137,14,19,12],[170,6,25,11],[184,28,22,12],[78,45,30,22],[114,-76,36,19],
  [81,-170,46,23],[129,136,34,42],[168,96,28,31],[251,105,54,30],[334,-101,68,80],
  [-51,127,26,26],[-73,-66,34,28],[-245,-108,74,73],[-332,162,89,54],[-384,64,38,57],
  [48,338,24,54],[-62,234,34,29],[-294,702,117,88],[452,762,130,74],[858,118,99,140],
  [-831,-30,116,88],[-967,201,96,145],[-436,-755,78,81],[928,-605,91,77]
];
const copse=[
  [115,9,13,17],[105,-15,20,13],[108,78,24,16],[109,-172,20,19],[-207,32,27,68],
  [50,96,19,24],[-73,145,36,36],[-120,-20,45,14],[-270,-259,97,70],
  [-316,335,118,68],[202,312,74,103],[397,0,72,84],[481,-222,35,41],[60,-523,149,39],
  [620,180,100,46],[-343,773,186,121],[-716,59,152,71],[-685,-205,73,85],[808,565,107,91]
];
const heath=[
  [316,-405,59,66],[238,-515,127,68],[16,-673,125,87],[-294,-540,109,84],[-467,-480,124,107],
  [362,164,47,32],[292,156,18,38],[300,203,49,34],[563,-404,114,150],[691,-222,88,101],
  [-572,-113,112,135],[-539,520,132,124],[-306,589,125,108],[450,475,155,114],[702,380,108,105],
  [910,-599,120,90],[-883,423,166,118],[384,-833,197,114]
];
const strand=[
  [204,918,27,11],[249,903,38,10],[327,908,32,10],[115,875,25,17],[-216,966,55,29],
  [-366,1027,75,24],[-765,880,93,29],[-890,216,29,35],[-1129,20,47,84],
  [897,411,47,58],[731,877,39,47],[910,615,39,31],[854,-788,45,37],[383,-945,69,53]
];

export function addHerbs(plant,add){
  function group(name,beds,grid,radius,build){
    const sprig=specimen(plant,radius);
    build(sprig);
    add(name,sprig.finish(),radius,grid,beds);
  }
  const origin=[0,0,0];
  group('Lupines',hay,4,47,({spire})=>{
    spire(origin,1.12,.46,rgb(0x7743d0));
    spire([.08,0,.09],.93,1.76,rgb(0xad66df));
  });
  group('Lavender',hay,4,38,({spire})=>{
    for(let i=0;i<5;i++)spire(polar(origin,golden*i,.091,0),.61+.13*sin(i*5),golden*i,rgb(i%2?0x9066df:0x896bd1),true);
  });
  group('Cornflowers',hay,6,39,({blade,stem,head})=>{
    for(let i=0;i<4;i++){
      const p=polar(origin,golden*i,.29,.63+.11*cos(i*4));
      stem(origin,p,.005,.003);
      for(let j=0;j<4;j++)blade(between(origin,p,.24+.15*j),golden*j,.073,.008,.075,.015,deep,blueGreen);
      head(p,.021,.023,rgb(0x22174b),rgb(0x582f93));
      for(let j=0;j<11;j++){
        const a=j*tau/11+golden*i;
        blade(p,a,.046,.012,.012+.017*cos(2*a+i),.014,rgb(0x2b2bd2),j%2?rgb(0x678eff):rgb(0x4980ff));
      }
    }
  });
  group('Buttercups',hay.concat(copse),5,29,({stem,floret})=>{
    for(let i=0;i<4;i++){
      const p=polar(origin,i*golden,.21,.46+.098*sin(i*7.8));
      stem(origin,p,.004,.003);
      floret(p,5,.034,.016,.016,rgb(0xff9c0b),rgb(0xffe333),honey,i*2.1);
    }
  });
  group('White clover',hay,5,22,({stem,blade,head})=>{
    for(let i=0;i<4;i++){
      const a=i*golden,p=polar(origin,a,.176,.31+.113*sin(6.7*i));
      stem(origin,p,.004,.003);
      for(let j=0;j<3;j++)blade(between(origin,p,.82),a+j*tau/3,.054,.024,.024,.02,blueGreen,rgb(0x86b148),true);
      for(let j=0;j<9;j++)head(polar(p,j*golden,.024*Math.sqrt(1-j/9),.0034*j),.012,.013,rgb(0xd99a9f),cream,4);
    }
  });
  group('Dandelions',hay,4,23,({stem,rosette,blade,head,dot,tri})=>{
    rosette(origin,9,.18,.026);
    const p=[.09,.52,0],q=[-.1,.41,.08];
    stem(origin,p,.005,.003);stem(origin,q,.006,.004);
    head(q,.029,.019,honey,honey);
    for(let i=0;i<22;i++)blade(q,i*golden,.046,.006,.02+.01*sin(i),0,honey,rgb(0xffe632));
    head(p,.014,.014,rgb(0x704d26),cream);
    for(let i=0;i<60;i++){
      const a=i*golden,h=i/30-1,f=.34*p[1]**2;
      const end=polar(p,a,.051*Math.sqrt(1-h*h),.051*h);
      const u=dot(p,shade(cream,.65),0,0,f);
      const v=dot(polar(end,a+PI/2,.003,0),cream,0,0,f);
      const w=dot(polar(end,a-PI/2,.003,0),cream,0,0,f);
      tri(u,v,w);tri(v,w,dot(up(end,.012),cream,0,0,f));
    }
  });
  group('Foxgloves',copse,4,40,({bells})=>{
    bells(origin,1.28,.2,rgb(0xdf4f99),true);
    bells([-.16,0,0],.94,2.47,rgb(0xc93a99),true);
  });
  group('Woodland bluebells',copse,6,27,({bells})=>{
    for(let i=0;i<3;i++)bells(polar(origin,i*golden,.1,0),.52+.1*sin(i*2),i*golden,rgb(i?0x6967e9:0x677efa),false);
  });
  group('Hart’s tongue ferns',copse,5,32,({arch})=>{
    for(let i=0;i<13;i++){
      const a=i*golden;
      arch(origin,a,.42+.13*cos(7*i),.33+.18*sin(6.75*i),.36,.05,rgb(i%2?0x8ea739:0x50822c),7);
    }
  });
  group('Ling heather',heath,6,46,({blade,stem,head})=>{
    for(let i=0;i<8;i++){
      const a=i*golden,t=polar(origin,a,.28,.52+.16*sin(i*8)),b=between(origin,t,.61);
      stem(origin,t,.012,.005,deep,green);
      for(let j=0;j<6;j++){
        const p=between(b,t,j/6);
        const bud=polar(p,j*golden,.013,0),c=rgb(i%3?0xdf88c5:0xbb78bd);
        head(bud,.018,.02,rgb(0x883267),c,5);
        blade(bud,j*golden,.025,.012,.011,.003,c,rgb(0xffcee6));
        blade(between(origin,b,j/6),a+golden*j,.087,.026,.1,.016,deep,rgb(0x708338));
      }
    }
  });
  group('Flowering gorse',heath,4,54,({blade,stem,floret})=>{
    for(let i=0;i<8;i++){
      const a=i*golden,t=polar(origin,a,.44+.185*sin(i),.64+.25*cos(i*1.93));
      stem(origin,t,.022,.006,deep,green);
      for(let j=0;j<12;j++){
        const p=between(origin,t,.15+.071*j);
        blade(p,j*golden,.129,.034,.155,.034,deep,rgb(0x74902f));
        if(j>9)floret(p,3,.038,.017,.041,rgb(0xee7f13),rgb(0xffd607),honey,i+j);
      }
    }
  });
  group('Alpine starwort',heath,5,32,({stem,floret,rosette})=>{
    rosette(origin,9,.14,.031,blueGreen);
    for(let i=0;i<3;i++){
      const p=polar(origin,i*golden,.142,.34+.1*cos(i*11));
      stem(origin,p,.005,.004);
      floret(p,11,.047,.011,.005,rgb(0xbc83bd),rgb(0xefceff),honey,i*1.3);
    }
  });
  group('Sea thrift',strand,7,34,({rosette,head,stem})=>{
    rosette(origin,14,.18,.009,blueGreen);
    for(let i=0;i<6;i++){
      const p=polar(origin,i*golden,.18,.48+.12*cos(i*4.7));
      stem(origin,p,.004,.003);
      for(let j=0;j<8;j++)head(polar(p,j*golden,.026*Math.sqrt(1-j/8),j*.005),.017,.018,rgb(0xcb446b),rgb(i%2?0xffafc1:0xf888bf),4);
    }
  });
  group('Marram grass',strand,7,51,({arch})=>{
    for(let i=0;i<28;i++){
      const a=i*golden,p=polar(origin,a,.205,.04);
      arch(p,a,.41+.22*sin(i),.57+.34*cos(i*3.8),.29,.014,rgb(i%3?0xc2b86b:0x8da370),5);
    }
  });
}
