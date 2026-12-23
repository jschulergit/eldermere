// The animal paddock has a yard, a roofed byre, a stock trough and a feed
// rack. Its origin is the centre of the yard, with the gate facing +Z.
export function farmyard(kit,town){
  const {place,face,box,beam,round,shade,lantern,detail}=kit;
  const {cos,sin,PI,hypot}=Math,tau=PI*2,sides=[-1,1];
  let seed=Math.imul(town.seed+19,7141);
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pick=items=>items[Math.floor(random()*items.length)];
  const wood=0x97613d,oak=0x6e422b,tan=0xb27e52,metal=0x383339,iron=0x483d36;
  const eaves=pick([0x496480,0xb46042,0xa35f42,0x435671]);
  const side=random()<.5?1:-1,byreX=side*1.81;
  const gateX=random()>.53?-.95:.95;
  const stock={wool:'sheep',grain:'cow',iron:'horse',guild:'horse',timber:'cow',wine:'pig',fish:'sheep'}[town.theme]||'sheep';
  const timber=(x,y,z,w,h,d,c=wood)=>box('wood',c,x,y,z,w,h,d);
  const brace=(a,b,r,c=oak,d=r)=>beam('wood',c,a,b,r,d);
  // Rail silhouettes keep the paddock legible from above.
  function fence(x,z,angle,length,count,sharePost=false){
    place(x,0,z,angle,()=>{
      const pitch=length/count;
      for(let j=0;j<count;j++){
        const X=j*pitch-length*.5,h=1.18+.11*random();
        if(j===0&&sharePost)continue;
        if(detail){
          timber(X,-.07,0,.155,h+.05,.155,oak);
          round('wood',wood,X,h-.02,0,.112,.036,.109,4);
          shade(X,0,.56);
        }else{
          face('cloth',oak,[X-.09,0,0],[X+.09,0,0],[X+.09,h,0],[X-.09,h,0]);
        }
      }
      for(const y of [.402,.91]){
        if(detail)timber(0,y,.069,length,.123,.079);
        else face('cloth',wood,[-length*.5,y,0],[length*.5,y,0],[length*.5,y+.145,0],[-length*.5,y+.145,0]);
      }
    });
  }
  const X=5.44,Z=4.82;
  fence(0,-Z,0,X*2,5);
  fence(X,0,-PI*.5,Z*2,5);
  fence(-X,0,PI*.5,Z*2,5);
  fence((-X+gateX-1.28)*.5,Z,PI,X+gateX-1.28,2,true);
  fence((X+gateX+1.28)*.5,Z,PI,X-gateX-1.28,2);
  place(gateX,0,Z,0,()=>{
    for(const s of sides){
      timber(s*1.25,-.06,0,.211,1.43,.211,oak);
      timber(s*1.041,.099,0,.137,1.09,.123);
      if(detail){
        round('wood',wood,s*1.25,1.37,0,.149,.036,.157,4);
        timber(s*1.25,1.316,0,.259,.059,.259,oak);
      }
    }
    for(const y of [.16,.558,.956]){
      timber(0,y,.089,2.193,.157,.065,tan);
      if(detail)for(const s of sides)box('solid',iron,1.041*s,y+.042,.12,.058,.067,.02);
    }
    brace([-1,.19,-.061],[1,1.026,-.061],.111);
    if(detail){
      for(const y of [.16,.956]){
        box('solid',metal,-.936,y+.055,.134,.649,.061,.026);
        round('solid',iron,-1.129,y+.015,.147,.048,.048,.147,6);
      }
      timber(1.17,.807,.157,.448,.064,.055,wood);
      box('solid',iron,1.226,.768,.156,.055,.165,.11);
      shade(0,0,2.54,.61);
    }
  });
  // Gabled byre with stone padstones, jowled posts and a hayloft.
  place(byreX,0,-3.02,0,()=>{
    const e=2.54,r=4.23;
    for(const s of sides){
      const p=s*3.22;
      const a=[p,e,1.956],b=[0,r,1.956],c=[0,r,-1.956],d=[p,e,-1.956];
      if(s<0)face('tile',eaves,a,b,c,d);
      else face('tile',eaves,b,a,d,c);
      if(detail){
        if(s<0)face('wood',oak,d,c,b,a);
        else face('wood',oak,c,d,a,b);
        brace(a,b,.159);brace(d,c,.137);
        timber(p,e-.081,0,.139,.178,4.01,oak);
      }
      face('plaster',0xe9c99e,[-s*2.89,e+.113,s*1.474],[s*2.89,e+.113,s*1.474],[0,r-.04,s*1.474]);
      for(const k of sides){
        timber(2.73*s,-.058,1.463*k,.198,2.87,.198,oak);
        if(detail){
          box('stone',0xc1ab90,2.73*s,-.037,1.463*k,.394,.312,.394,.47,1);
          brace([s*2.73,1.91,k*1.463],[s*1.995,2.669,k*1.463],.161);
        }
      }
      timber(s*2.695,.012,0,.084,1.26,2.889,wood);
      if(detail){
        timber(s*2.706,1.24,0,.128,.119,2.942,oak);
        timber(s*2.705,1.91,0,.12,.116,2.931,oak);
        brace([s*2.73,1.89,1.47],[s*2.73,2.738,.612],.136);
        brace([s*2.723,e+.172,1.531],[0,r-.034,1.531],.165);
        brace([s*1.734,e+.22,1.542],[s*.669,3.552,1.542],.115);
        timber(.702*s,e+.137,1.547,.139,1.185,.149,oak);
      }
    }
    timber(0,.004,-1.47,5.51,2.69,.093,oak);
    face('plaster',0xd0b18e,[-2.89,e+.113,-1.448],[2.89,e+.113,-1.448],[0,r-.04,-1.448]);
    timber(0,e-.046,1.469,5.89,.272,.282,oak);
    if(!detail)return;
    shade(0,.285,6.24,3.78);
    timber(0,r-.021,0,.172,.11,4.093,oak);
    for(let j=-6;j<=6;j++)timber(j*.399,.051,-1.397,.048,2.54,.072,wood);
    for(const h of [.16,1.18,2.36])timber(0,h,-1.342,5.49,.156,.083,oak);
    for(const s of sides)brace([s*2.67,.28,-1.277],[0,2.391,-1.277],.123);
    timber(0,2.771,1.511,1.26,1.023,.085,0x352018);
    for(let j=0;j<7;j++)timber((j-3)*.173,2.78,1.563,.163,.927,.065,wood);
    for(const h of [2.893,3.481])timber(0,h,1.602,1.191,.112,.049,oak);
    brace([-.51,2.947,1.607],[.51,3.523,1.607],.079);
    lantern(-2.73*side,1.92,1.53);
  });
  // A slatted manger, straw, and a two-tined wooden hay fork.
  const hay=[0xb2803d,0xcd9543,0xe3b760,0xf2d07a,0xbaa04e];
  place(-side*2.856,0,-3.56,0,()=>{
    if(!detail){
      box('wood',wood,0,0,0,2.22,.87,1.01);
      round('cloth',0xe1b358,0,.78,0,.894,.18,.611,6);
      return;
    }
    shade(0,.073,3.24,1.99);
    timber(0,.305,0,2.11,.11,.689,oak);
    for(const s of sides){
      for(const k of sides)brace([s*1.03,.007,k*.165],[s*1.03,.957,k*.618],.111);
      timber(0,.854,s*.577,2.28,.105,.096,oak);
      for(let j=-3;j<=3;j++)brace([j*.271,.342,s*.281],[j*.271,.895,s*.59],.067,wood);
    }
    for(let i=-2;i<=2;i++)round('cloth',hay[i+2],i*.376,.396,0,.307,.514,.629+random()*.138,8,.51,1);
    for(let i=0;i<69;i++){
      const x=random()*2.02-1.01,z=random()*.705-.35;
      face('cloth',pick(hay),[x,.91,z],[x+.071,.913,z],[x+random()*.33-.17,1.07+random()*.449,z+random()*.39-.192]);
    }
    const f=-side*1.54;
    brace([f,.16,.862],[f+.44*side,1.942,-.239],.047,tan);
    for(const s of sides)brace([f+s*.134,.009,.976],[f+.031*side,.311,.772],.043);
  });
  place(-side*4.71,0,.029,PI*.5,()=>{
    box('stone',0xcdbfa6,0,-.04,0,2.637,.42,.804);
    if(!detail)return;
    for(const s of sides){
      box('stone',0xecdbc0,0,.36,.366*s,2.66,.165,.13);
      box('stone',0xd3c7af,1.261*s,.36,0,.134,.165,.621);
    }
    box('solid',0x53818b,0,.366,0,2.402,.088,.634);
    shade(0,0,3.62,1.208);
  });
  if(detail){
    for(let k=0;k<158;k++){
      const t=random()*tau,r=random()**.62;
      const bed=k<90;
      const x=(bed?byreX:-side*2.856)+cos(t)*r*(bed?2.88:1.82);
      const z=(bed?-2.29:-3.178)+sin(t)*r*(bed?1.92:1.39);
      const a=t*5.7,p=[x,.019,z];
      face('cloth',pick(hay),p,[x-.031*sin(a),.016,z+.031*cos(a)],[x+.315*cos(a),.03+.043*random(),z+.315*sin(a)]);
    }
  }
  // Sections run from rump to brisket. The more upright breeds carry the
  // knee and hock higher, the rear cannon standing behind the stifle.
  const horse=stock==='horse',pig=stock==='pig',cow=stock==='cow',sheep=stock==='sheep';
  const coats=horse?[0x955033,0x402720,0xbd7f48]:pig?[0xc18768,0x563d34,0xe29c7b]:
    cow?[0x994427,0x47261c,0xb96e36]:[0xeee0ba,0xb99d72,0xfff1d6,0xdbcaab];
  const horn=0xe8c98f,eye=0x1e1716,hoof=0x372824;
  const shape=horse?
    [[-1.033,1.21,0,0],[-.943,1.25,.289,.237],[-.69,1.265,.425,.37],[-.43,1.22,.41,.337],
    [-.09,1.171,.437,.393],[.341,1.199,.438,.387],[.636,1.245,.452,.364],[.892,1.208,.292,.255],[.97,1.231,0,0]]:
    pig?[[-.858,.53,0,0],[-.754,.513,.272,.231],[-.521,.529,.364,.31],[-.18,.518,.397,.341],
    [.261,.505,.362,.322],[.586,.526,.301,.282],[.741,.505,0,0]]:
    cow?[[-1.026,.966,0,0],[-.943,.97,.346,.313],[-.686,1,.456,.407],[-.289,.927,.476,.428],
    [.093,.921,.51,.453],[.42,.963,.461,.413],[.726,1.01,.46,.366],[.912,.913,.316,.25],[1,.922,0,0]]:
    [[-.704,.635,0,0],[-.609,.68,.22,.212],[-.39,.677,.32,.301],[-.16,.659,.34,.323],
    [.123,.651,.338,.32],[.348,.66,.318,.28],[.511,.671,.251,.236],[.621,.687,0,0]];
  function animal(x,z,heading,scale,id,feeding=false){
    const coat=coats[id%coats.length],pale=0xf4e6ce;
    const mask=sheep?(id%2===0?0x493732:0xd2b286):coat;
    const fore=horse?.65:cow?.67:pig?.437:.344,hind=horse?-.69:cow?-.705:pig?-.494:-.422;
    const h=horse?1.228:cow?.946:pig?.498:.648;
    const yaw=side>0?heading:PI-heading;
    place(x*side,0,z,yaw,()=>{
      const p=(a,b,c)=>[a*scale,b*scale,c*scale];
      if(!detail){
        const length=horse||cow?1.89:pig?1.494:1.193;
        const w=horse||cow?.71:.52;
        const b=h-w*.56;
        box('cloth',coat,0,b*scale,0,length*scale,w*scale,w*scale);
        beam('cloth',mask,p(fore,h,0),p(fore+.434,h+(feeding?-.37:.296),0),.334*scale);
        for(const u of [hind,fore])face('cloth',mask,p(u-.106,0,0),p(u+.105,0,0),p(u+.087,b+.026,0),p(u-.11,b+.023,0));
        return;
      }
      shade(0,0,(horse||cow?2.83:2.04)*scale,1.26*scale,.013);
      // Tapered rings with shared edges. In the side view the section axes
      // of the neck, muzzle and tail follow the tangent of their centreline.
      function loft(rows,n,c,axis='curve',ruffle=0){
        let prev;
        for(let j=0;j<rows.length;j++){
          const [x,y,r,w,z=0]=rows[j],u=rows[Math.max(0,j-1)],v=rows[Math.min(j+1,rows.length-1)];
          const d=hypot(v[0]-u[0],v[1]-u[1])||1;
          const dx=axis==='body'?1:axis==='up'?0:(v[0]-u[0])/d;
          const dy=axis==='body'?0:axis==='up'?1:(v[1]-u[1])/d;
          const ring=[];
          for(let i=0;i<n;i++){
            const a=i*tau/n,f=1+ruffle*cos(i*4.907+j*7.18),R=r*cos(a)*f,W=w*sin(a)*f;
            const q=axis==='out'?p(x+R,y+W,z):p(x-dy*R,y+dx*R,z+W);
            const light=axis==='out'?.84+.14*sin(a):.872+.144*dx*cos(a);
            ring.push([q,light*f]);
          }
          if(prev)for(let i=0;i<n;i++){
            const k=(i+1)%n,[a,A]=prev[i],[b,B]=prev[k],[v,V]=ring[k],[w,W]=ring[i];
            const tint=typeof c==='function'?c(j,i):c;
            if(!u[2])face('cloth',tint,a,v,w,null,null,[A,V,W]);
            else if(!r)face('cloth',tint,a,b,w,null,null,[A,B,W]);
            else face('cloth',tint,a,b,v,w,null,[A,B,V,W]);
          }
          prev=ring;
        }
      }
      const bead=(x,y,z,r,h,w,c,n=6)=>loft([[x,y-h,0,0,z],[x,y,r,w,z],[x,y+h,0,0,z]],n,c,'up');
      const piebald=cow&&id!==2;
      const hide=(j,i)=>{
        if(!piebald)return coat;
        const patch=(j===3&&i!==0&&i!==9)||(j===4&&i!==6)||
          (j===5&&(i<7&&i>3||i===9||i===0))||(j>5&&i===5)||(j===2&&i===3);
        return patch?pale:coat;
      };
      loft(shape,sheep?12:10,hide,'body',sheep?.064:0);
      for(const s of sides)for(const front of [false,true]){
        const dx=front?fore:hind,dz=s*(horse?.185:cow?.211:pig?.109:.147);
        const stride=s*(id===1?-.084:.068)*(horse||cow?1:.61);
        const W=horse?.078:cow?.082:pig?.071:.05;
        const foot=dx+stride+(front?.008:-.053);
        const bend=front?-.03:.084;
        const knee=dx+stride*.55+(front?.008:-.128)*(pig||sheep?.51:1);
        const legTint=sheep?mask:cow&&front&&piebald?0xf0dcc0:coat;
        const hoofHeight=horse?.105:cow?.089:.058;
        loft([[foot+.02,-.007,W*1.22,W,dz],[foot,hoofHeight,W*.91,W*.82,dz],
          [foot-.034,h*.172,W*.85,W*.76,dz],[knee,h*.422,W*1.02,W*.88,dz],
          [dx+bend,h*.715,W*(front?1.34:2.38),W*1.39,dz],
          [dx,h*.933,W*(front?1.89:2.74),W*(pig?1.25:1.82),dz],[dx,h*1.24,0,0,dz]],6,
          j=>j===1?hoof:horse&&(j===2||j===3)?(id===2?pale:0x493025):j>4&&!sheep?coat:legTint,'up');
        shade(foot*scale,dz*scale,.34*scale,.309*scale,.017);
      }
      const hair=id===2?0xd9b178:0x37231e;
      if(horse||cow){
        const reach=horse?-.91:-.95;
        const tipZ=id===1?.237:-.173;
        loft([[reach,h+.283,0,0],[reach-.138,h+.172,.056,.068],
          [reach-.205,h*.74,horse?.079:.023,horse?.071:.024,tipZ*.46],
          [reach-.246,h*.46,horse?.099:.04,horse?.105:.044,tipZ*.81],
          [reach-.27,h*.218,0,0,tipZ]],6,j=>horse||j>3?hair:coat);
        if(cow&&id===0){
          bead(-.472,.532,0,.243,.194,.19,0xdc9c83,8);
          for(const s of sides)for(const k of sides)bead(-.483+.082*k,.359,s*.083,.024,.074,.02,0xcb8f77,4);
        }
      }else if(sheep)bead(-.624,.648,0,.096,.203,.085,coat);
      else{
        const ring=[];
        for(let j=0;j<=11;j++){
          const f=.091-.005*j,t=1.3+j*.84;
          ring.push([-.902+f*sin(t),.618+f*cos(t),j===11?0:.017,.017,.012*j]);
        }
        loft(ring,4,coat);
      }
      const hx=horse?1.048:cow?1.07:pig?.721:.643;
      const headY=feeding?(horse?.524:cow?.434:pig?.27:.283):horse?1.854:cow?1.281:pig?.513:1.006;
      const headX=hx+(feeding?(horse||cow?.235:.111):0);
      const width=horse?.161:cow?.192:pig?.198:.115;
      const neckRoot=horse?.503:cow?.564:pig?.362:.283;
      const h0=(headY+h)*.5;
      loft([[neckRoot-.09,h,0,0],[neckRoot+.027,h,pig?.25:.323,width*(pig?1.22:1.57)],
        [(headX+neckRoot)*.5,h0,horse?.39:cow?.306:.222,width*1.23],
        [headX,headY,width*1.11,width*.898],[headX+.133,headY,0,0]],8,coat);
      if(horse){
        const dx=headX-neckRoot,dy=headY-h;
        const len=hypot(dx,dy);
        const upper=(t,radius)=>[neckRoot+dx*t-dy/len*radius,h+dy*t+dx/len*radius];
        loft([[...upper(.04,.216),0,0],[...upper(.27,.356),.062,.072],
          [...upper(.52,.393),.075,.073],[...upper(.816,.291),.062,.066],
          [...upper(1,.162),.048,.049],[...upper(1.057,.131),0,0]],6,hair);
      }
      // Rotate face, ears, eyes and horns together about the poll.
      const tilt=feeding?(horse?1.117:cow?1.07:pig?.476:.83):horse?.681:cow?.58:pig?.198:.58;
      const d=horse?.51:cow?.472:pig?.36:.328;
      const head=(a,b,z=0)=>[headX+cos(tilt)*a+sin(tilt)*b,headY-sin(tilt)*a+cos(tilt)*b,z];
      const profile=(a,b,f,g)=>{const [x,y]=head(a,b);return [x,y,f*width,g*width]};
      const snout=pig?0xdd897c:cow?0xbb8378:horse?0x453331:0x332724;
      loft([profile(-.185,0,0,0),profile(-.05,.008,.99,.84),profile(d*.209,0,1.135,1),
        profile(d*.531,-.014,.893,.774),profile(d*.829,-.012,.681,.624),
        profile(d*.955,-.01,.684,.643),profile(d,.004,pig?.688:.568,pig?.631:.514),profile(d+.015,.006,0,0)],
        9,(j,i)=>j>=5?snout:horse&&id!==1&&(i===0||i===8)?pale:mask);
      // A leather halter and brass cheek rings on the standing draught mare.
      if(horse&&id===0){
        loft([profile(.336,-.011,.851,.771),profile(.372,-.011,.82,.744)],10,0x512b1e);
        for(const s of sides){
          const cheek=(a,b,z)=>p(...head(a,b,z*s));
          face('cloth',0x65341d,cheek(-.067,-.056,.157),cheek(.092,-.1,.15),
            cheek(.101,-.072,.166),cheek(-.067,-.022,.157));
          face('cloth',0x65341d,cheek(.092,-.1,.15),cheek(.358,-.049,.122),
            cheek(.357,-.016,.122),cheek(.101,-.072,.166));
          for(const [a,b,w] of [[.35,-.031,.121],[.101,-.082,.16]]){
            const [u,v,k]=head(a,b,w*s);
            bead(u,v,k,.024,.024,.014,0xd9a352,7);
          }
        }
      }
      for(const s of sides){
        const [ex,ey,ez]=head(.238*d,.33*width,s*.906*width);
        bead(ex,ey,ez,.032,.029,.023,eye);
        bead(ex+.009,ey+.011,ez+s*.016,.007,.007,.008,0xfff0d8,4);
        const [nx,ny,nz]=head(d,.142*width,s*.287*width);
        bead(nx,ny,nz,.016,.021,.016,eye,5);
        const earBase=head(-.017,width*.58,width*.64*s);
        const earLength=horse?.171:pig?.126:.143;
        const [u,v,q]=earBase;
        const earTip=[u+(pig?.16:-.068),v+(horse?.236:pig?.103:.041),q+earLength*s*(horse?.59:1)];
        const earMid=[u-.038,(v+earTip[1])*.5+.029,q+earLength*.61*s];
        loft([[u,v,.029,.038,q],[earMid[0],earMid[1],pig?.093:.055,.076,earMid[2]],[earTip[0],earTip[1],0,0,earTip[2]]],5,mask,'out');
        face('cloth',pig?0xfab2a2:0x875944,p(u+.025,v,q),p(earMid[0]+.045,earMid[1]-.031,earMid[2]),p(...earTip));
        if((cow&&id<2)||(sheep&&id===0)){
          const [j,k,z0]=head(-.024,width*.693,s*width*.51);
          const tine=cow?
            [[j,k,.051,.061,z0],[j-.021,k+.106,.047,.042,z0+.164*s],[j+.047,k+.266,0,0,z0+.253*s]]:
            [[j,k,.061,.066,z0],[j-.121,k+.057,.062,.066,z0+.087*s],
            [j-.181,k-.059,.044,.053,z0+.136*s],[j-.141,k-.155,.043,.038,z0+.174*s],
            [j-.034,k-.167,.027,.031,z0+.181*s],[j-.02,k-.095,0,0,z0+.193*s]];
          loft(tine,6,horn);
        }
      }
      if(sheep)bead(headX-.036,headY+.109,0,.127,.076,.106,coat,7);
    });
  }
  animal(-1.696,1.606,-.561,1,0);
  animal(1.703,-.336,PI+.561,.951,1,true);
  animal(1.422,2.54,PI+.16,horse?.637:pig?.464:.583,2);
  if(pig||sheep)animal(-2.36,2.94,-.317,pig?.397:.52,3);

  if(!detail)return;
  // Small forage clumps beneath the outer rails survive the grazing stock.
  for(const s of sides)for(let i=0;i<7;i++){
    const x=i<5?s*5.37:s*(i===5?3.33:4.71),z=i<5?i*1.88-4.14:4.71;
    for(let j=0;j<16;j++){
      const a=j*2.401,b=.12+.122*random();
      const u=x+.12*cos(a),v=z+.12*sin(a);
      const c=pick([0x687a2a,0x98a23f,0xb29940,0x798b42]);
      face('cloth',c,[u,0,v],[u+.05*sin(a),0,v-.05*cos(a)],
        [u+b*cos(a),.11+.34*random(),v+b*sin(a)],null,null,[.36,.43,1.41]);
    }
  }
  // The hens gather near the feed rack. Their wings and tail feathers
  // are separate so the colours read even against the loose straw.
  function hen(x,z,heading,coat,pecking){
    place(x,0,z,heading,()=>{
      const wing=pecking?0xbd7b37:0xbcb297,tail=pecking?0x43251d:0x464649;
      const hx=pecking?.291:.156,hy=pecking?.103:.461;
      shade(0,0,.618,.446,.021);
      for(const s of sides){
        const u=.03*s,v=.042*s;
        face('cloth',0xd0952e,[u,.015,v],[u+.02,.015,v],[u+.015,.17,v],[u-.015,.17,v]);
        face('cloth',0xe4aa4b,[u-.019,.007,v-.016],[u+.108,.013,v],[u,.017,v+.02]);
      }
      const ring=(a,b,h,r,w)=>[a+r*cos(tau*b/7),h,w*sin(tau*b/7)];
      function birdBody(rows,col){
        for(let i=0;i<7;i++){
          const P=(j,k)=>ring(rows[j][0],k,...rows[j].slice(1));
          face('cloth',col,P(0,i),P(1,i),P(1,i+1));
          face('cloth',col,P(1,i),P(2,i),P(2,i+1),P(1,i+1));
          face('cloth',col,P(2,i),P(3,i),P(2,i+1));
        }
      }
      birdBody([[0,.097,0,0],[0,.173,.164,.127],[-.048,.308,.187,.121],[pecking?-.12:.026,.367,0,0]],coat);
      birdBody([[hx,hy-.094,0,0],[hx,hy-.026,.071,.059],[hx,hy+.049,.058,.049],[hx,hy+.083,0,0]],coat);
      for(const s of sides){
        const p=[hx,hy,.047*s];
        face('cloth',coat,[0,.149,.102*s],[.012,.336,.077*s],p);
        face('cloth',coat,[.012,.336,.077*s],[.147,.251,.067*s],p);
        face('cloth',wing,[-.218,.284,.074*s],[.004,.312,.13*s],[.046,.203,.138*s],[-.089,.183,.117*s]);
        face('cloth',tail,[-.198,.242,.026*s],[-.113,.334,.061*s],[-.319,.462,.083*s],[-.355,.391,.061*s]);
        face('cloth',eye,[hx+.015,hy,.059*s],[hx+.039,hy+.008,.059*s],[hx+.021,hy+.028,.055*s]);
        face('cloth',0xeabe50,[hx+.048,hy-.021,.032*s],[hx+.112,hy-.01,0],[hx+.055,hy+.024,.016*s]);
      }
      for(let k=-1;k<=1;k++)face('cloth',0xaf3422,[hx-.026+.032*k,hy+.052,0],[hx+.021+.032*k,hy+.052,0],[hx+.033*k,hy+.119-.012*k,0]);
    });
  }
  hen(-side*2.57,-1.65,-.62,0x9b461d,true);
  hen(-side*3.29,-1.07,-1.95,0xf4e8c6,false);
}
