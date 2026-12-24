// Each square uses the host town's material batches and local paving datum.
// Distinct trades carry the same livery on the well, stall and table linen.
const liveries={
  wool:   [0x684387,0xe2ae71,0x496480],
  fish:   [0x1e747c,0x72bdb3,0x435671],
  wine:   [0x8f233d,0xc87c49,0xc49478],
  timber: [0x406e49,0xb99552,0x497571],
  grain:  [0xd18025,0x9d4639,0xc89168],
  guild:  [0x245092,0xe8ac4b,0x496480],
  iron:   [0x963728,0xb87c49,0x435671]
};
const {PI,sin,cos}=Math,tau=2*PI,sides=[-1,1];
const oak=0x875032,heart=0x683923,board=0xbb8754,dark=0x4b2b1f;
const iron=0x424047,steel=0x909ba1,gilt=0xe9b04b,cream=0xffeac1,flax=0xc59457;
const stones=[0xd3c6ad,0xbbaf98,0xd9c8af,0xb5b1a7,0xc7b998];
// Neighbouring ports and mills keep different guild colours, even when
// their traders carry the same goods.
const bunting={
  eastwatch:0x23558a,littlewick:0x49866c,pinecross:0x35635b,
  lindenholt:0x6f7030,northpass:0x672739,stoneleigh:0x345898,
  greenbank:0x9a5423,barrowfair:0x932a5f,brineport:0x343883
};

export function market(kit,town){
  const {box,face,beam,round,place,shade,detail}=kit;
  const theme=town.theme,seed=town.seed>>>0,small=town.size==='small';
  const [colour,trim,tile]=liveries[theme]||liveries.guild;
  const dye=bunting[town.slug]??colour;
  const plank=(x,y,z,w,h,d,c=oak)=>box('wood',c,x,y,z,w,h,d);
  const trimBar=(a,b,s,c=heart)=>beam('wood',c,a,b,s);
  const ground=(x,z,w,d=w)=>{if(detail)shade(x,z,w,d,.016);};

  // A horizontal shaft, with independently wound caps and staves.
  function spindle(key,c,x,y,z,len,r,n=9,cap=true){
    const end=(s,i)=>[x+s*len/2,y+r*sin(i*tau/n),z+r*cos(i*tau/n)];
    for(let i=0;i<n;i++){
      const a=end(-1,i),b=end(1,i),d=end(-1,i+1),e=end(1,i+1);
      face(key,c,a,b,e,d);
      if(cap){
        face(key,c,[x-len/2,y,z],a,d);
        face(key,c,[x+len/2,y,z],e,b);
      }
    }
  }

  function well(){
    const cap=theme==='guild'||(theme==='fish'&&seed%4!==1)||
      (theme==='timber'&&seed%4!==2)||(theme==='wine'&&seed%4===1);
    const blocks=detail?12:8;
    const ring=(r,y,i)=>[r*sin(tau*i/blocks),y,r*cos(tau*i/blocks)];
    // Stagger the three courses. The inner faces descend to dark water.
    function course(y,h,r,R,stagger,coping){
      for(let i=0;i<blocks;i++){
        const j=i+stagger,l=j+1,t=y+h,bevel=detail?.031:0;
        const c=stones[((seed%5)+2*i+(stagger?1:3))%5];
        const left=ring(r,t-bevel,j),right=ring(r,t-bevel,l);
        const outerA=ring(r-bevel,t,j),outerB=ring(r-bevel,t,l);
        const innerA=ring(R,t,j),innerB=ring(R,t,l);
        face('stone',c,ring(r,y,j),ring(r,y,l),right,left,null,[.62,.62,1,1]);
        if(detail)face('stone',c,left,right,outerB,outerA);
        if(coping||detail)face('stone',c,outerA,outerB,innerB,innerA);
        if(detail)face('stone',c,ring(R,y,l),ring(R,y,j),innerA,innerB,null,[.41,.41,.76,.76]);
      }
    }
    if(detail){
      ground(0,0,4.44);
      for(let j=0;j<3;j++)course(.004+.248*j,.248,j?1.142:1.238,.858,j%2*.5,false);
      round('solid',0x183a3b,0,.081,0,.871,.871,.012,12);
    }else round('stone',0xbdad99,0,0,0,1.17,1.17,.75,8);
    course(.748,.192,1.215,.805,.5,true);
    for(const s of sides){
      const x=s*1.045;
      plank(x,.905,0,.206,2.287,.228,heart);
      if(!detail)continue;
      box('stone',0xe3cfaf,x,.932,0,.334,.223,.354);
      for(const h of [1.15,2.05,2.39,2.88])box('solid',iron,x,h,0,.225,.068,.25);
      for(const q of sides){
        trimBar([x,2.47,0],[x,3.06,q*.693],.116);
        round('gold',gilt,x,1.175,q*.128,.022,.022,.046,6);
      }
      plank(x,3.023,0,.162,.148,2.16,oak);
    }
    if(detail){
      spindle('wood',board,0,2.25,0,2.74,.102);
      for(let j=-4;j<5;j++)spindle('solid',j%2?flax:0xe4b971,j*.058,2.25,0,.056,.147,9,false);
      for(const s of sides)spindle('solid',iron,s*1.211,2.25,0,.112,.144,8);
      trimBar([1.333,2.25,0],[1.333,1.975,.222],.087);
      spindle('wood',board,1.51,1.975,.222,.427,.044,7);
      // The pail hangs below the winding stock. Its bail meets the rope.
      round('solid',flax,0,1.598,.131,.017,.017,.654,6);
      for(const s of sides)beam('solid',iron,[0,1.625,.131],[s*.213,1.39,.131],.021);
      round('wood',board,0,1.019,.131,.158,.208,.388,11,.76,1,false);
      round('solid',dark,0,1.39,.131,.203,.203,.005,11);
      for(const h of [1.061,1.339]){
        const r=.166+(h-1.061)*.129;
        round('solid',iron,0,h,.131,r,r+.006,.04,11,.81,1,false);
      }
    }else plank(0,2.127,0,2.52,.23,.23,board);

    if(cap){
      // A steep, copper-tipped pavilion above the coastal and guild wells.
      const n=8,top=theme==='guild'?5.04:4.73;
      round('tile',tile,0,3.207,0,1.864,1.431,.215,n,1,1,false);
      round('tile',tile,0,3.422,0,1.431,.119,top-3.422,n);
      round('wood',heart,0,3.037,0,1.846,1.865,.17,n);
      round('gold',gilt,0,top-.034,0,.154,.016,.477,n);
      for(let i=0;i<n;i++){
        const p=(r,y,j=0)=>[r*sin((i+j)*tau/n),y,r*cos((i+j)*tau/n)];
        face('wood',heart,[0,3.037,0],p(1.846,3.037,1),p(1.846,3.037));
        if(!detail)continue;
        trimBar([0,3.017,0],p(1.817,3.017),.072,oak);
        beam('tile',tile,p(1.45,3.43),p(.1,top),.068);
        trimBar(p(1.849,3.116),p(1.849,3.116,1),.059,board);
        round('gold',gilt,...p(1.822,3.079),.045,.048,.071,6);
      }
    }else{
      for(const s of sides)place(0,0,0,s===1?0:PI,()=>{
        face('tile',tile,[1.66,3.012,1.283],[1.66,3.012,-1.283],[0,4.46,-1.283],[0,4.46,1.283]);
        face('wood',heart,[1.66,2.93,-1.283],[1.66,2.93,1.283],[0,4.378,1.283],[0,4.378,-1.283]);
        face('plaster',cream,[-1.49,3.066,1.156],[1.49,3.066,1.156],[0,4.407,1.156]);
        plank(1.645,2.832,0,.145,.191,2.625);
        plank(0,2.987,1.172,3.174,.14,.144,heart);
        if(detail){
          for(const t of sides){
            trimBar([1.68*t,2.963,1.289],[0,4.452,1.289],.145);
            trimBar([.94*t,3.096,1.173],[0,3.719,1.173],.089);
          }
          for(let i=-1;i<=1;i++)trimBar([1.596,2.868,.975*i],[0,4.263,.975*i],.128);
          plank(0,3.117,1.179,.109,1.225,.091);
        }
      });
      box('tile',tile,0,4.406,0,.179,.128,2.765);
    }
    // Split-colour pointed pennons under the eaves.
    if(detail)plank(0,2.967,0,2.45,.15,.15);
    if(detail)for(const s of sides)place(0,0,0,s===1?0:PI,()=>{
      for(const q of sides){
        const x=q*.77;
        trimBar([q*1.035,2.525,.013],[q*.58,2.978,.013],.105);
        const v=(u,h)=>[x+u,h,.152+.075*(3-h)];
        face('cloth',dye,v(-.16,2.978),v(.16,2.978),v(.16,2.592),v(-.16,2.592));
        face('cloth',dye,v(-.16,2.592),v(0,2.427),v(.16,2.592));
        face('cloth',gilt,[x-.102,2.712,.179],[x,2.594,.188],[x+.102,2.712,.179],[x,2.846,.17]);
      }
    });
  }
  // A striped curved canopy over an open counter. Both distance levels
  // share all stripe boundaries, the drop and the outline of the valance.
  function stall(){
    const w=small?3.33:4.46,b=small?1.337:1.51;
    ground(0,0,w+.49,2*b+.816);
    for(const s of sides){
      const x=s*(w/2-.16);
      plank(x,0,-b+.196,.117,3.23,.127,heart);
      plank(x,0,b-.173,.117,2.54,.127,heart);
      if(detail){
        for(const q of sides)trimBar([x,(q<0?2.68:2.053),q*(b-.175)],[x-s*.412,q<0?3.262:2.461,q*(b-.175)],.071);
        trimBar([x,2.329,b-.17],[x,2.501,b-.795],.081);
        ground(x,-b+.196,.62);
      }
    }
    const stripes=small?7:9;
    for(let i=0;i<stripes;i++){
      const a=w*(i/stripes-.5),d=w/stripes,c=i%2?cream:dye;
      const p=(x,t)=>[a+d*x,3.386-.866*t-.195*sin(PI*t),2*b*(t-.5)];
      const n=detail?5:1;
      for(let j=0;j<n;j++)face('cloth',c,p(0,(j+1)/n),p(1,(j+1)/n),p(1,j/n),p(0,j/n));
      face('cloth',c,p(0,1),p(1,1),[a+d,2.292,b],[a,2.292,b]);
      face('cloth',c,[a,2.292,b],[a+d,2.292,b],[a+.5*d,2.117,b+.043]);
      if(detail){
        const pt=(u,v)=>[a+d*u,2.292-.175*v,b+.006+.043*v];
        face('cloth',i%2?dye:cream,pt(0,0),pt(.506,1),pt(.506,.78),pt(.097,0));
        face('cloth',i%2?dye:cream,pt(1,0),pt(.494,1),pt(.494,.78),pt(.903,0));
      }
    }
    plank(0,.026,.67,w-.34,.859,.793,heart);
    plank(0,.885,.67,w-.163,.102,.972,board);
    if(!detail)return;
    plank(0,3.197,-b+.194,w,.112,.141);
    plank(0,2.374,b-.174,w,.125,.14);
    lamp(w*.5-.47,b-.171);
    for(const s of sides){
      plank(s*(w/2-.185),.13,.697,.122,.744,.902,oak);
      plank(0,.31+s*.206,1.068,w-.224,.061,.069);
    }
    plank(0,.71,-b+.24,w-.213,.129,.594,board);
    for(const t of [-.4,0,.4])plank(w*t,0,-b+.24,.134,.721,.157);
    // An embroidered runner, with a colour echo on the public table.
    face('cloth',dye,[-.38,.997,1.165],[.38,.997,1.165],[.38,.997,.245],[-.38,.997,.245]);
    face('cloth',dye,[-.38,.182,1.165],[.38,.182,1.165],[.38,.997,1.165],[-.38,.997,1.165]);
    for(const y of [.243,.32])face('cloth',trim,[-.38,y,1.17],[.38,y,1.17],[.38,y+.028,1.17],[-.38,y+.028,1.17]);
    const span=(w-.58)/3;
    for(let i=0;i<3;i++){
      const x=(i-1)*span;
      place(x,.995,.69,0,()=>{
        plank(0,0,0,span-.07,.087,.714,oak);
        plank(0,.062,.352,span-.041,.124,.058,board);
        for(const s of sides)plank(s*(span/2-.037),.041,0,.044,.163,.743,board);
        wares(i,span);
      });
    }
    for(const s of sides){
      plank(s*w*.287,.84,-b+.24,.58,.384,.51,oak);
      plank(s*w*.287,1.201,-b+.24,.61,.051,.54,board);
    }
    for(const [i,c] of [dye,trim,cream].entries())spindle('cloth',c,0,.949+.185*i,-b+.26,.894,.099,7);
    const left=-w/2+.562;
    // Balance beam on the rear counter lip, with shallow brass pans.
    plank(left,.861,.158,.583,.111,.241);
    trimBar([left,.913,.093],[left,2.063,.093],.051,heart);
    beam('gold',gilt,[left-.321,2.047,.126],[left+.321,1.991,.126],.043);
    for(const s of sides){
      const x=left+.269*s,y=1.746-.023*s;
      for(const t of sides)beam('solid',flax,[x,y+.277,.126],[x,y,.126+t*.132],.011);
      round('gold',gilt,x,y-.071,.126,.071,.142,.078,8);
    }
  }

  function lamp(x,z){
    kit.light(x,1.875,z,1.5,4.6,2.3);
    round('solid',iron,x,2.17,z,.024,.024,.24,6);
    round('solid',iron,x,2.031,z,.186,.043,.169,6);
    round('glow',0xffc165,x,1.716,z,.107,.135,.319,6);
    round('gold',gilt,x,1.669,z,.094,.152,.055,6);
    for(let j=0;j<6;j++){
      const a=tau*j/6;
      beam('solid',iron,[x+.103*sin(a),1.691,z+.103*cos(a)],[x+.135*sin(a),2.043,z+.135*cos(a)],.023);
    }
  }

  function wares(i,span){
    const x=span*.247;
    if(theme==='fish'){
      for(const s of sides){
        const u=x*s;
        // Silver bodies taper into a forked tail.
        round('solid',i===1?0x7796ac:0xb0c6cc,u,.09,.041,.129,.052,.183,6);
        for(const t of sides)face('cloth',0x8b9383,[u,.136,-.028],[u+t*.118,.185,-.295],[u,.124,-.21]);
      }
    }else if(theme==='wine'){
      for(const s of sides){
        const c=i?0x35513a:0x8e4732,u=s*x;
        round('solid',c,u,.083,0,.133,.161,.244,7,1,1,false);
        round('solid',c,u,.327,0,.161,.067,.135,7,1,1,false);
        round('solid',c,u,.462,0,.067,.064,.144,7);
        round('solid',flax,u,.582,0,.061,.061,.077,6);
      }
    }else if(theme==='grain'){
      for(let k=0;k<4;k++){
        const u=k%2?x:-x,z=k<2?.153:-.148;
        round('solid',i===1?0xd38434:0xf4b750,u,.071,z,.139,.155,.126,7,1,1,false);
        round('solid',0xffca70,u,.197,z,.155,.047,.074,7);
      }
    }else if(theme==='iron'){
      for(const s of sides){
        round('solid',steel,s*x,.087,0,.176,.129,.226,8,.52,1,false);
        round('solid',0xadbbc4,s*x,.313,0,.129,.009,.092,8);
        round('gold',gilt,s*x,.141,0,.183,.175,.056,8,.91,1,false);
        box('solid',iron,s*x,.073,.159,.045,.188,.049);
      }
    }else{
      const bolts=theme==='wool',logs=theme==='timber';
      for(let j=0;j<3;j++){
        const y=j===2?.371:.19,z=j===2?0:j?.139:-.139;
        const c=[dye,trim,cream,0x608c7a,0xc65b39][i+j];
        if(logs||bolts)spindle(logs?'wood':'cloth',logs?board:c,0,y,z,span-.198,.119,7);
        else{
          box('solid',c,0,.09+.13*j,0,span-.215,.123,.488);
          box('solid',cream,0,.11+.13*j,.012,span-.268,.079,.491);
        }
      }
    }
  }
  function barrel(x,y,z,r){
    const h=2.54*r,n=detail?9:6;
    if(!detail){round('wood',board,x,y,z,r,r,h,n);return;}
    round('wood',board,x,y,z,r,1.143*r,h*.54,n,.65,1,false);
    round('wood',board,x,y+h*.54,z,r*1.143,r,h*.46,n);
    for(const t of [.093,.485,.891]){
      const b=r*(1.178-.31*Math.abs(t-.485));
      round('solid',iron,x,y+h*t,z,b,b,h*.073,n,.9,1,false);
    }
  }

  function wagon(){
    // One axle and a pair of pegged shafts resting on a prop.
    ground(0,0,2.518,2.347);
    plank(0,.675,0,1.274,.129,2.034,oak);
    for(const s of sides){
      plank(.46*s,.601,1.112,.104,.089,3.375,heart);
      if(detail){
        plank(.456*s,-.018,1.615,.094,.692,.096);
        for(const t of sides)plank(.597*s,.694,.866*t,.081,.684,.088,heart);
        for(const y of [.824,1.127]){
          plank(.624*s,y,0,.079,.19,1.974,board);
          plank(0,y+.036,.961*s,1.191,.188,.081,board);
        }
        wheel(.817*s,s);
      }else{
        plank(.617*s,.828,0,.112,.451,1.938,board);
        spindle('wood',heart,.767*s,.636,0,.095,.628,8);
      }
    }
    if(detail)spindle('wood',heart,0,.625,0,2.06,.097,8);
    if(theme==='wine'||theme==='fish'||theme==='guild'){
      barrel(0,.807,-.432,.37);
      barrel(0,.807,.405,.325);
    }else if(theme==='timber'){
      place(0,.801,0,PI/2,()=>{
        const logs=detail?6:3;
        for(let j=0;j<logs;j++){
          const z=j<3?(j-1)*.328:j<5?(j-3.5)*.336:0;
          spindle('wood',j%2?board:oak,.093*sin(j),.166+.288*(j<3?0:j<5?1:2),z,2.317,.17,6);
        }
      });
    }else{
      for(const s of sides){
        const key=theme==='grain'||theme==='wool'?'cloth':'wood',col=key==='wood'?oak:theme==='grain'?0xeeae52:cream;
        box(key,col,0,.809,s*.45,1.044,.768,.855);
        if(detail)for(const p of sides)box('solid',heart,p*.34,.797,s*.45,.056,.798,.867);
      }
    }
  }
  function wheel(x,s){
    const r=.621,y=.638,n=12;
    for(let j=0;j<n;j++){
      const v=(k,R,d)=>[x+d,y+R*cos(k*tau/n),R*sin(k*tau/n)];
      const a=v(j,r,-.057),b=v(j+1,r,-.057),c=v(j+1,r,.057),d=v(j,r,.057);
      face('solid',iron,a,b,c,d);
      const e=v(j,r-.074,-.057),f=v(j+1,r-.074,-.057),g=v(j+1,r-.074,.057),h=v(j,r-.074,.057);
      face('wood',board,e,h,g,f);
      face('wood',oak,a,e,f,b);
      face('wood',oak,d,c,g,h);
      if(j%2===0)trimBar([x,y,0],v(j,r-.037,0),.048,board);
    }
    spindle('wood',board,x,y,0,.242,.146,9);
    spindle('solid',iron,x+s*.127,y,0,.026,.08,8);
    ground(x,0,.41,.73);
  }
  function trestles(){
    const w=small?2.42:3.46;
    ground(0,0,w+.774,3.289);
    plank(0,.754,0,w,.153,1.047,board);
    for(const s of sides){
      plank(0,.419,s*1.04,w-.107,.103,.374,oak);
      plank(s*w*.363,0,0,.186,.78,.903,heart);
      if(!detail)continue;
      for(const t of sides){
        plank(s*w*.365,0,t*1.042,.166,.417,.364,heart);
        trimBar([s*w*.366,.112,t*1.042],[s*w*.17,.43,t*1.042],.091);
      }
      trimBar([s*w*.364,.144,0],[s*w*.158,.78,0],.131);
    }
    if(!detail)return;
    plank(0,.243,0,w-.409,.105,.105,heart);
    face('cloth',dye,[-.362,.92,.544],[.362,.92,.544],[.362,.92,-.544],[-.362,.92,-.544]);
    for(const s of sides){
      const x=w*.263*s;
      place(0,0,0,s===1?0:PI,()=>{
        face('cloth',dye,[-.362,.541,.57],[.362,.541,.57],[.362,.92,.544],[-.362,.92,.544]);
        face('cloth',trim,[-.362,.594,.574],[.362,.594,.574],[.362,.621,.571],[-.362,.621,.571]);
      });
      round('wood',board,x,.9,.147,.172,.227,.078,9);
      round('solid',0xb26626,x,.974,.147,.146,.083,.101,8);
      round('solid',0x8e4d34,x-.17,.909,-.199,.081,.11,.206,8,.8,1,false);
      round('solid',dark,x-.17,1.098,-.199,.103,.103,.004,8);
    }
    round('solid',0x994126,0,.923,0,.153,.202,.247,9,.72,1,false);
    round('solid',0xb95336,0,1.17,0,.202,.092,.114,9,.82,1,false);
    round('solid',0x783c27,0,1.284,0,.092,.108,.103,9);
  }

  function trade(){
    // Colourful, open trade rack opposite the counter.
    const w=small?1.287:1.731;
    ground(0,0,2*w+.71,2.32);
    for(const s of sides){
      plank(s*w,0,0,.152,2.434,.164,heart);
      if(detail){
        plank(s*w,.04,0,.196,.142,1.317);
        for(const t of sides)trimBar([w*s,.137,t*.555],[w*s,.944,0],.106);
      }
    }
    plank(0,2.212,0,2*w+.484,.149,.173,oak);
    if(['wool','guild','fish'].includes(theme)){
      const n=theme==='fish'&&detail?7:5;
      for(let i=0;i<n;i++){
        const x=w*.88*(2*(i+.5)/n-1),a=x-w*.77/n,b=x+w*.77/n;
        const c=[trim,dye,cream,dye,trim][i%5];
        if(theme==='fish'){
          const h=1.118+.118*sin(i*7.34);
          if(!detail){
            face('cloth',steel,[x-.129,h+.22,.08],[x,h,.08],[x+.129,h+.22,.08],[x,2.27,.08]);
            continue;
          }
          beam('solid',flax,[x,2.258,.029],[x,h+.547,.08],.027);
          round('solid',0x798d9e,x,h,.08,.058,.147,.277,8,.81,1,false);
          round('solid',0xb1c4cc,x,h+.277,.08,.147,.048,.326,8,1,.86,false);
          for(const s of sides){
            face('cloth',0x658397,[x,h+.525,.087],[x+.148*s,h+.762,.065],[x,h+.68,.082]);
            face('cloth',0x516a75,[x+s*.104,h+.196,.098],[x+s*.206,h+.362,.074],[x+s*.102,h+.308,.093]);
            round('solid',0x161c2c,x+.057*s,h+.067,.135,.021,.015,.035,5);
          }
        }else{
          const y=.724+.081*cos(i*5.37);
          face('cloth',c,[a,y,.194],[b,y,.194],[b,2.384,.104],[a,2.384,.104]);
          face('cloth',c,[a,y,.194],[x,y-.281,.205],[b,y,.194]);
          if(detail){
            face('cloth',i===2?dye:gilt,[x-.105,1.69,.165],[x,1.517,.179],[x+.105,1.69,.165],[x,1.851,.155]);
            face('cloth',c,[a,2.384,.104],[b,2.384,.104],[b,2.207,-.187],[a,2.207,-.187]);
          }
        }
      }
    }else{
      const cols=theme==='wine'?[oak,heart,oak]:theme==='iron'?[iron,steel,iron]:[dye,trim,cream];
      for(let j=0;j<3;j++){
        const x=(j-1)*w*.605;
        face('cloth',cols[j],[x-.221,1.612,.14],[x+.221,1.612,.14],[x+.221,2.338,.104],[x-.221,2.338,.104]);
        face('cloth',cols[j],[x-.221,1.612,.14],[x,1.395,.164],[x+.221,1.612,.14]);
      }
    }
    if(!detail)return;
    if(theme==='wine'){
      for(let j=-1;j<=1;j++)barrel(j*w*.57,.007,.546,.298);
    }else{
      plank(0,0,.532,w*1.63,.438,.692,board);
      for(const s of sides)plank(0,.282+s*.111,.887,w*1.666,.044,.051,heart);
      if(theme==='iron'){
        plank(0,1.101,.448,1.993,.135,.116,oak);
        for(const s of sides)plank(.925*s,.44,.458,.095,.82,.116,heart);
        for(const i of [-1,0,1]){
          const x=i*.711;
          box('solid',steel,x,.432,.536,.125,1.107,.045);
          box('solid',0x4e6071,x,.489,.558,.032,.936,.008);
          box('solid',iron,x,1.123,.535,.188,.053,.083);
          box('gold',gilt,x,1.436,.536,.438,.084,.116);
          plank(x,1.518,.536,.076,.27,.078);
          round('gold',gilt,x,1.78,.536,.091,.046,.115,6);
        }
      }else if(theme==='grain'){
        for(let j=-2;j<=2;j++){
          const x=j*w*.288;
          round('cloth',flax,x,.437,.52,.189,.212,.471,7,.68,1,false);
          round('cloth',cream,x,.908,.52,.212,.085,.104,7);
          round('solid',oak,x,.992,.52,.103,.102,.055,7);
        }
      }else if(theme==='timber'){
        for(let j=0;j<6;j++)spindle('wood',j%2?oak:board,.035*sin(j),.57+.236*(j<3?0:j<5?1:2),.537+.279*(j<3?j-1:j<5?j-3.5:0),w*1.66,.137,7);
      }
    }
  }

  well();
  // Quarter turns keep all four approaches clear. The stall, cart and
  // other furniture face the square in every orientation.
  const offset=small?5.25:6.56;
  place(0,0,0,(seed%4)*PI/2,()=>{
    place(-offset,0,-offset,small?.143:.25,stall);
    place(offset,0,-offset-.765,-.209,wagon);
    place(offset,0,offset,PI+.286,trestles);
    place(-offset,0,offset,PI-.281,trade);
  });
}
