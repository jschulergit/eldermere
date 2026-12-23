// Smallholdings on the two sides of the hill road, with dry-stone boundaries
// and a lane leading up from the barley field. Distances are in metres.
export function smallholdings(land,kit){
  const {move,polar,mix,v,quad,tri,mapped,rod,board,berry,blade,cluster,bloom,block,finish,rock}=kit;
  const {PI,cos,sin,hypot}=Math,tau=PI*2,sides=[-1,1];
  let seed=649735;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const r=(lo,hi)=>lo+(hi-lo)*random(),pick=colors=>colors[Math.floor(random()*colors.length)];
  const greens=[0x46752c,0x639039,0x3e671e,0x759a40,0x5a8226];
  const young=[0x99af37,0x8fa932,0x75a230,0x7da333];
  const ivy=[0x365a2e,0x3b6527,0x73903e,0x537831,0x698d38];
  const lumber=[0x825936,0x926640,0x734b31,0x91643e];
  const honey=[0xf7b619,0xf87c1f,0xffcc29];
  // Lobed vine leaves, each folded along a raised vein.
  function palmate(p,a,size,slope,c){
    const base=v(p,c,.52);
    const tip=(x,y,z,k)=>v(polar(polar(p,a,size*x,size*(y+slope*x)),a+PI*.5,size*z,0),c,k,.122*size*hypot(x,z));
    const vein=tip(.42,.1,0,1.32),end=tip(1,0,0,1.12);
    for(const s of sides){
      const p1=tip(.64,-.01,s*.186,1.05),p2=tip(.68,-.15,s*.574,.89);
      const p3=tip(.29,-.079,s*.415,.97),p4=tip(.074,-.14,s*.65,.79);
      const p5=tip(-.13,-.041,s*.24,.68);
      tri(vein,end,p1);tri(vein,p1,p2);tri(vein,p2,p3);tri(vein,p3,p4);tri(vein,p4,p5);tri(base,vein,p5);
    }
  }
  // Each run has a metre-based local axis. The footing follows uneven ground
  // and the individual stones meet with offset joints.
  function wall(x,z,X,Z,h=.9,wear=0){
    const length=hypot(X-x,Z-z),a=Math.atan2(Z-z,X-x),dx=cos(a),dz=sin(a);
    const ground=t=>land.heightAt(x+dx*t,z+dz*t);
    const rows=Math.max(3,Math.round(h/.2)),rise=h/rows;
    const top=t=>rows-(wear&&sin(t*.93+X)+.47*cos(2.31*t)>1.04?wear:0);
    const crowns=[];
    for(let j=0;j<=rows;j++){
      const cap=j===rows;
      let t=0;
      while(t<length-.001){
        const width=cap?r(.34,.69):t===0&&j%2?r(.21,.32):r(.45,.91);
        const stride=length-t<width+.22?length-t:width;
        const mid=t+stride*.5;
        if(j>=top(mid)&&!cap){t+=stride;continue;}
        const y=ground(mid)+(cap?top(mid)*rise:j*rise)-.064;
        const height=cap?r(.117,.207):rise+.012;
        const cross=(cap?.307:.284-.013*j)+r(-.019,.02);
        const col=pick([0xa7997f,0xb6aa91,0x8b8881,0xc4b39d,0x998e77,0xb8a693,0x928a7c]);
        const inset=.042,slide=r(-.024,.024),w=stride*.5-.003;
        const outline=[[-w+inset,-cross],[w-inset,-cross],[w,-cross+inset],[w,cross-inset],[w-inset,cross],[-w+inset,cross],[-w,cross-inset],[-w,-cross+inset]];
        // Project the top separately so the stone grain follows the wall on
        // both sides without stretching across the bevel or the coping.
        const at=(u,b,f,tint,k,upper=false)=>{
          const U=x+dx*(mid+u)-dz*(b+slide),V=z+dz*(mid+u)+dx*(b+slide),Y=y+f;
          const along=mid+y*.63+u;
          return mapped([U,Y,V],tint,k*1.74,.67*(upper?along:along+b*.92),.67*(upper?b+Y:Y));
        };
        const moss=cap&&random()<.34?pick([0x819047,0x8b8c4d,0x849457]):col;
        const center=at(0,0,height+.006,moss,1.12,true);
        for(let i=0;i<8;i++){
          const [u,b]=outline[i],id=center+1+i*5,next=center+1+(i+1)%8*5;
          const uneven=r(-.012,.012);
          at(u*.95,b*.92,j||cap?-.006:-.21,col,.38);
          at(u,b,.032+uneven,col,.77);
          at(u,b,height-.027+uneven,col,r(.88,1.1));
          const tone=r(.91,1.08);
          at(u*.93,b*.9,height+uneven,moss,tone);
          at(u*.93,b*.9,height+uneven,moss,tone,true);
          for(let q=0;q<3;q++)quad(id+q,id+q+1,next+q+1,next+q);
          tri(id+4,center,next+4);
        }
        if(cap)crowns.push([mid,y+height,cross]);
        t+=stride;
      }
    }
    return ()=>{
      for(const [t,y,width] of crowns){
        const pos=(u,b,h)=>[x+dx*(t+u)-dz*b,y+h,z+dz*(t+u)+dx*b];
        const cover=sin(t*.81+z*.37)+cos(1.73*t+x)+r(-.75,.75);
        if(cover<-.78)continue;
        for(let k=0;k<3;k++){
          const p=pos(r(-.19,.19),r(-.22,.22),-.004);
          cluster(p,r(.09,.206),7,ivy);
          if(random()<.24){
            const q=polar(p,a+r(-.7,.7),.055,r(.07,.21));
            rod(p,q,.005,.003,0x6e7a2a,3);
            bloom(q,.038,pick([0xdcabff,0xffeaab,0x966fd1,0xfff6de]));
          }
        }
        for(const s of sides){
          if(random()<.33&&cover<.2)continue;
          const b=s*(width+.025);
          let prev=pos(0,0,0);
          const n=Math.floor(r(3,7)+Math.max(0,cover)*2);
          const drop=Math.min(h*.96,n*.106);
          for(let j=0;j<=n;j++){
            const q=pos(.083*sin(t+1.52*j),b+.012*sin(j),.019-drop*j/n);
            rod(prev,q,.008,.005,0x574825,3);
            for(const dir of sides){
              const k=r(.078,.156)*(1-.3*j/n);
              palmate(q,a+s*PI*.5+dir*.88,k,-.72,pick(ivy));
            }
            prev=q;
          }
        }
        if(cover>.25)for(const s of sides){
          const foot=pos(0,.35*s,ground(t)-y-.018);
          cluster(foot,.25,10,ivy);
          for(let k=0;k<9;k++)blade(foot,2.4*k,r(.08,.19),r(.11,.38),.018,pick(greens),.048);
        }
      }
    };
  }
  function boundaries(label,lines){
    const plant=lines.map(line=>wall(...line));
    finish(label+' masonry',240,rock);
    plant.forEach(f=>f());
    finish(label+' ivy and wallflowers',117);
  }
  boundaries('Hill road',[
    [-117,12.87,-117,31.19,1.02,1],[-117,35.27,-117,41.44,.87],
    [-125.45,41.6,-122.48,41.6,.84],[-120.04,41.6,-117,41.6,.84],
    [-102,11.84,-102,26.56,.92,1],[-101.7,26.56,-95.36,26.56,.89],
    [-86.9,45,-83.8,45,.76],[-81.81,45,-79.84,45,.76],
    [-87.16,29.52,-87.16,40.2,.75],[-79.53,27.4,-79.53,37.74,.81,1],
    [-134.98,24.62,-127.39,24.62,.71,1]
  ]);
  boundaries('Orchard lane',[
    [-120,61,-116,61,.88],[-135.57,62.31,-135.57,74.72,.8,1],
    [-158.37,82,-158.37,95.2,1.07,2],[-157.98,95.5,-149.24,95.5,.96,1],
    [-138.25,95.76,-138.25,85,.76],[-138.25,85,-131.27,85,.73],
    [-82.42,90.3,-75.97,90.3,.76,1],[-81.05,100.3,-72.23,100.3,.88]
  ]);
  boundaries('Mill boundary',[
    [129,-18,143.68,-12.73,.76,1],[146.37,-11.76,151,-10.1,.73,1],
    [129,-18,129,-21.22,.68,1]
  ]);
  // Stepped, ribbed profiles for earthenware, winter squash and alliums.
  function turned(p,profile,c,n,lobes=0){
    let prev;
    for(const [radius,y,k] of profile){
      let first;
      for(let j=0;j<n;j++){
        const a=tau*j/n,f=1+.094*cos(lobes*a);
        const id=v(polar(p,a,radius*(lobes?f:1),y),c,k*(lobes?f:1));
        if(!j)first=id;
        if(prev!==undefined){
          const b=(j+1)%n;
          quad(prev+j,id,first+b,prev+b);
        }
      }
      prev=first;
    }
  }
  function pot(x,z,size,tint){
    const p=[x,5,z];
    turned(p,[[.16,0,.43],[.18,.054,.65],[.249,.282,.98],[.24,.315,.68],[.271,.32,.86],[.268,.372,1.24],[.224,.372,1.07],[.214,.321,.41]].map(([a,b,c])=>[a*size,b*size,c]),tint,15);
    const root=move(p,0,.31*size,0);
    berry(root,.218*size,0x543822,.21,12);
    for(let i=0;i<8;i++){
      const end=polar(root,i*2.4,r(.07,.206)*size,r(.22,.53)*size);
      rod(root,end,.009,.004,0x4d7a26,3);
      cluster(mix(root,end,.66),.142*size,8,greens);
      bloom(end,r(.047,.079)*size,pick([0xf1ab32,0xeb5323,0xffe770,0xf47921]));
    }
  }
  function bunch(p,white){
    const c=white?[0xc2c750,0xb0bd42,0xa5ba39,0xe4d774]:[0x40204f,0x623869,0x562652,0x7c4b87];
    const q=move(p,r(-.038,.038),-.116,.01);
    rod(p,q,.009,.006,0x758331,4);
    for(let k=0;k<19;k++){
      const t=k/19;
      berry(polar(q,k*2.4,.078*(1-t*t),-.226*t),r(.03,.039),pick(c),1.16,5);
    }
  }
  function tendril(p,a){
    for(let i=0;i<13;i++){
      const q=polar(p,a+i*.87,.043-i*.002,-.014);
      rod(p,q,.0035,.003,0x91a839,3);p=q;
    }
  }
  // A walk-through grape bower with pegged braces. Each climbing vine
  // winds around a post and sends two fruiting arms across the rafters.
  function bower(x,z,length,sections,white){
    const h=7.53,step=length/sections;
    for(const s of sides){
      const X=x+1.05*s;
      board([X,h,z-length*.5],.168,.194,length+.65,pick(lumber));
      for(let j=0;j<=sections;j++){
        const Z=z-j*step;
        const root=[X,4.95,Z];
        block(X,4.94,Z,.36,.32,.36);
        board(root,.162,2.64,.162,pick(lumber));
        board([X,7.39,Z],.236,.127,.236,0x754729);
        rod([X,6.99,Z],[X-.63*s,h+.14,Z],.063,.067,0x876343,6);
        for(const k of sides)if((j||k<0)&&(j<sections||k>0)){
          rod([X,7.03,Z],[X,h+.055,Z+k*.61],.064,.064,0x634329,5);
        }
        const c=white?j%2===1:j%3===2;
        let prev=move(root,s*.161,.04,0);
        for(let i=1;i<=19;i++){
          const angle=s*i*.46+j*3.9;
          const q=move(root,.156*cos(angle),.147*i,.156*sin(angle));
          rod(prev,q,.023,.021,0x724724,5);
          if(i>2){
            for(const side of sides)palmate(q,angle+side*.88,r(.132,.26),r(-.65,.22),pick(greens));
            if(i%6===4)tendril(q,angle);
          }
          prev=q;
        }
        for(const k of sides)if((j||k<0)&&(j<sections||k>0)){
          let p=[X,h+.19,Z];
          for(let l=1;l<=9;l++){
            const q=[X+s*.153*cos(l),h+.2+.17*sin(l*.82),Z+k*step*l/17];
            rod(p,q,.017,.012,0x705134,4);
            for(let i=0;i<5;i++)palmate(q,2.4*i+l,r(.19,.33),r(-.91,.18),pick(i===2?young:greens));
            if(l===3||l===8)bunch(move(q,-.139*s,-.084,0),c);
            p=q;
          }
        }
      }
    }
    for(let i=0;i<=sections*4;i++){
      const Z=z-i*step*.25;
      board([x,h+.192,Z],2.99,.139,.128,pick(lumber));
      for(const s of sides){
        let prev=[x+.98*s,h+.19,Z];
        for(let j=0;j<7;j++){
          const q=[x+s*(1.06-j*.173),h+.315+.087*sin(i+j),Z+.165*cos(j*1.8+i)];
          rod(prev,q,.012,.008,0x646420,4);
          for(let k=0;k<4;k++)palmate(q,k*2.4+j*i,r(.166,.275),r(-.53,.36),pick(greens));
          if(j===3&&random()<.68)bunch(move(q,0,-.124,.13),i%3===1);
          prev=q;
        }
      }
    }
  }
  // Open-sided vineyard trellises. Vines follow two rails between oak posts.
  function espaliers(x,z,length,white){
    const sections=Math.ceil(length/2.4),step=length/sections;
    for(let i=0;i<=sections;i++){
      const Z=z-i*step;
      board([x,4.94,Z],.112,1.96,.112,pick(lumber));
      for(const h of [.86,1.53])board([x,h+4.974,Z],.146,.058,.155,0x44382b);
      if(i===sections)continue;
      const p=[x+r(-.095,.095),4.96,Z-step*.5];
      const q=move(p,-.085,.52,.091);
      rod(p,q,.026,.021,0x795336,6);rod(q,[x,5.87,p[2]],.023,.018,0x745532,5);
      for(const s of sides){
        let prev=[x,5.87,p[2]];
        for(let j=0;j<8;j++){
          const pt=[x+.111*sin(j),5.87+.07*sin(j+i),p[2]+s*j*.063*step];
          rod(prev,pt,.012,.009,0x725331,4);
          if(j%2===0){
            const tip=move(pt,r(-.17,.17),r(.74,1.08),r(-.16,.16));
            rod(pt,tip,.014,.007,0x677931,4);
            for(let k=0;k<6;k++){
              const o=mix(pt,tip,(k+.5)/6);
              for(const face of sides)palmate(o,(face<0?PI:0)+r(-.96,.96),r(.15,.245),r(-.77,.28),pick(k>4?young:greens));
            }
            if(j===2||j===6){
              const end=move(pt,s*.215,.24,0);
              rod(mix(pt,tip,.33),end,.008,.005,0x5a6723,3);
              bunch(end,white);
            }
            if(j===4)tendril(tip,s*1.2);
          }
          prev=pt;
        }
      }
    }
    for(const y of [5.82,6.47])board([x,y,z-length*.5],.066,.092,length+.32,pick(lumber));
  }
  bower(-121.27,40.9,6.5,3,true);
  for(let i=0;i<3;i++)espaliers(-100.68+i*3.05,25.15,12.43,i===1);
  for(let i=0;i<2;i++)espaliers(-134.51+i*2.49,73.6,10.63,i===0);
  finish('Trained vines and table grapes',139);
  // Interleaved slate pavers leave open earth between the beds.
  for(let j=0;j<16;j++)for(const s of sides){
    block(-121.27+s*.378,4.943,42.12-j*1.32+r(-.021,.021),.717,.089,1.251);
  }
  function gourd(p,radius,tint){
    const profile=[[.37,0,.31],[.79,.18,.62],[1,.69,.93],[.93,1.21,1.06],[.63,1.47,1.23],[.27,1.5,.92],[.016,1.37,.58]];
    turned(p,profile.map(([d,y,k])=>[radius*d,radius*y,k]),tint,28,7);
    const root=move(p,0,1.39*radius,0);
    rod(root,move(root,.032,.43*radius,.013),radius*.12,radius*.074,0x695628);
    for(let j=0;j<5;j++)blade(root,j*tau/5,radius*.32,.021,.026,0x787426);
  }
  function runner(p,phase){
    const a=phase*2.4;
    const top=move(p,r(-.105,.105),r(1.26,1.48),.054);
    rod(p,top,.019,.015,0x97713c,5);
    let prev=p;
    for(let i=1;i<=15;i++){
      const q=polar(mix(p,top,i/15),a+i*1.46,.038,.018);
      rod(prev,q,.007,.005,0x487127,3);
      const k=a+i*2.4;
      if(i>2){
        for(const sign of sides)blade(q,k+sign*.56,.18,.01,.074,pick(greens),.047);
        if(i%3===0){
          const node=polar(q,k,.129,.045),bend=polar(node,k,.029,-.109);
          rod(q,node,.005,.004,0x5c8530,3);
          rod(node,bend,.018,.014,0x7b992e,5);
          rod(bend,move(bend,-.026,-.104,.016),.014,.005,0xabbe49,5);
          bloom(node,.042,0xff572c);
        }
      }
      prev=q;
    }
  }
  function herb(p,kind){
    if(kind==='chive'){
      for(let i=0;i<17;i++)blade(p,i*2.4,r(.04,.19),r(.16,.35),.009,0x629344,.07);
      for(let i=0;i<3;i++){
        const q=polar(p,i*2.4,.102,r(.38,.58));
        rod(p,q,.005,.004,0x779c40,3);
        for(let j=0;j<9;j++)berry(polar(q,j*2.4,.034,.025*cos(7*j)),.022,pick([0xb06aca,0xde9fd9,0xb782d1]),1.23,4);
      }
    }else if(kind==='rosemary'){
      for(let i=0;i<7;i++){
        const q=polar(p,i*2.4,r(.06,.208),r(.29,.54));
        rod(p,q,.006,.004,0x655f2c,3);
        for(let k=0;k<12;k++){
          const o=mix(p,q,k/12);
          for(const s of sides)blade(o,k*2.4+s*1.56,.058,.067,.009,pick([0x798e63,0x476e56,0x4c6937]),.006);
        }
        if(i%3===1)bloom(q,.025,0xa3a5e8);
      }
    }else{
      const colors=kind==='basil'?[0x6c9a20,0x67962c,0x80ab2c]:[0x2f7847,0x478745,0x429155];
      for(let i=0;i<5;i++){
        const q=polar(p,i*2.4,r(.08,.15),r(.26,.48));
        rod(p,q,.009,.005,0x588733,3);
        for(let k=1;k<=5;k++){
          for(const s of sides)blade(mix(p,q,k/5),i+k*1.52+s*1.57,.11+.051*(1-k/5),.03,.066,pick(colors),.033);
        }
      }
    }
  }
  function plot(x,z,crop){
    const w=1.57,d=3.55,y=5.183;
    board([x,4.982,z],w,.202,d,0x493425);
    for(const s of sides){
      board([x+s*.804,4.976,z],.065,.248,d+.075,pick(lumber));
      board([x,4.976,z+s*1.79],1.67,.247,.067,pick(lumber));
      for(const k of sides)board([x+s*.798,4.966,z+k*1.744],.109,.322,.105,0x775333);
    }
    for(let j=0;j<54;j++){
      berry([x+r(-.73,.73),y-.007,z+r(-1.7,1.7)],r(.024,.068),pick([0x694b35,0x715138,0x453024]),.57,4);
    }
    const squash=crop==='pumpkin',beans=crop==='beans',onion=crop==='onion';
    const cols=squash||beans?2:onion?5:3,rows=squash?5:beans?6:8;
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
      const p=[x+((i+.5)/cols-.5)*1.44+r(-.03,.03),y,z+((j+.5)/rows-.5)*3.31+r(-.05,.05)];
      if(squash){
        for(let k=0;k<8;k++){
          const a=k*2.4+j,q=polar(p,a,r(.16,.39),r(.07,.27));
          rod(p,q,.012,.007,0x65862e,4);
          palmate(q,a,r(.12,.24),r(-.58,.23),pick(greens));
          if(k===4)bloom(q,.092,pick(honey));
        }
        const end=move(p,r(-.105,.105),.013,r(-.124,.124));
        gourd(end,r(.129,.236),pick([0xef7612,0xd2510b,0xe19f21,0x6a8027,0xf78813]));
      }else if(beans)runner(p,i*7+j);
      else if(onion){
        berry(move(p,0,.031,0),.082,pick([0xc98848,0x923453,0xe1ce95]),1.01);
        for(let k=0;k<7;k++)blade(move(p,0,.084,0),k*2.4,r(.044,.184),r(.17,.39),.018,pick([0x6d8557,0x569063,0x7caa67]),.09);
      }else if(crop==='lettuce'){
        const violet=(i+j*7)%5===1;
        for(let k=0;k<23;k++){
          const t=k/22;
          const c=violet?pick([0x882f4c,0x6f4150,0xa34a58]):t<.52?pick([0x577d31,0x5c9d45]):pick([0x99bc37,0xb0c953]);
          blade(move(p,0,.073*t,0),k*2.4+i,.264-.201*t,.128+.139*t,.122-.092*t,c,.04+.07*t);
        }
      }else herb(p,crop);
    }
    if(beans)for(const s of sides)rod([x+s*.358,6.31,z-1.72],[x+s*.358,6.31,z+1.72],.024,.024,0xa57f54,5);
  }
  // The inn's kitchen plot runs from the hill road up to the old shade tree.
  plot(-123.56,37.84,'pumpkin');plot(-119.01,37.84,'chive');
  plot(-123.56,32.3,'beans');plot(-119.01,32.3,'basil');
  plot(-123.56,27.44,'onion');plot(-119.01,27.44,'lettuce');
  plot(-123.56,22.6,'lettuce');plot(-119.01,22.6,'rosemary');
  pot(-122.96,42.15,.89,0xb6552d);pot(-119.59,42.14,1.18,0xc26737);
  pot(-119.08,42.29,.68,0x965337);
  finish('Kitchen plots and runner beans',112);
  // Herb beds and seasonal vegetables shared between the riverside houses.
  plot(-85.60,31.55,'mint');plot(-81.31,31.55,'beans');
  plot(-85.60,36.46,'chive');plot(-81.31,36.46,'basil');
  plot(-85.60,41.66,'rosemary');
  plot(-125.93,81.14,'lettuce');plot(-129,81.09,'pumpkin');
  plot(-79.53,95.53,'onion');plot(-76.66,95.53,'lettuce');
  plot(-73.74,95.53,'mint');
  for(const [x,z] of [[-86.43,44.49],[-80.7,44.51],[-126.8,84.4],[-131.17,78.93],[-80,99.52],[-135.15,60.92]]){
    pot(x,z,r(.86,1.17),pick([0xc8653d,0xaf6033,0x9e4928]));
  }
  finish('Mint, rosemary, chives and vegetables',107);
}
