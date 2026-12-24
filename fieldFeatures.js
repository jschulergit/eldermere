// The five field species share the body lofts in fauna.bin. These smaller
// features need much finer sampling and move independently of the skull.
// Distances are fractions of each species' own nose-to-poll measurement.
const {cos,sin,sqrt,PI,abs,max,min}=Math;
const TAU=2*PI;
const unit=t=>max(0,min(1,t));
const sides=[-1,1];
const ink=0x160f0e,soot=0x392823,cream=0xdac4a3;

// Orbit centre, radius, forward component of the gaze, lid aspect, iris.
// The same radius defines the wet outer cornea in both rendering paths.
export const orbits={
  goat:    [.217,.046,.377,.081,.395,.62,0xae7d3d],
  fox:     [.266,.046,.396,.076,.704,.63,0x743d18],
  rabbit:  [.348,.072,.391,.096,.479,.84,0x54311d],
  boar:    [.276,.044,.385,.057,.422,.59,0x76401c],
  squirrel:[.311,.065,.387,.099,.536,.85,0x4e2b19]
};

export function fieldFeatures(cfg,paint){
  const {species,young,head,jaw,ears,eyes,tube,egg,pos,types,vertex,idx,hy,hz}=cfg;
  const {L,drop,coat,dorsal,earH,random}=paint;
  const goat=species==='goat',fox=species==='fox',boar=species==='boar',rabbit=species==='rabbit';
  const squirrel=species==='squirrel',small=squirrel||rabbit;
  const [ex,ey,ez,R,forward,aspect,iris]=orbits[species];
  const lateral=sqrt(1-forward*forward);
  function zone(material,fn){
    const start=pos.length/3;
    fn();
    for(let i=start;i<pos.length/3;i++)types[i]=material;
  }
  const oval=(bone,c,x,y,z,w,h,d,n=16)=>egg(bone,c,x*L,hy+y*L,hz+z*L,w*L,h*L,d*L,n);
  const stroke=(bone,c,points,n=8)=>tube(bone,c,points.map(([x,y,z,w,h=w])=>[x*L,hy+y*L,hz+z*L,w*L,h*L]),n);
  function link(first,n,reverse=false){
    for(let j=0;j<n;j++){
      const i=first+j,k=first+(j+1)%n;
      if(reverse)idx.push(i,i+n,k,k,i+n,k+n);
      else idx.push(i,k,i+n,k,k+n,i+n);
    }
  }

  for(const {s,b} of eyes){
    // Sweep iris and pupil directly onto a single curved surface. A goat's
    // pupil is a horizontal slot, a fox's is vertical, rodents' are round.
    const lens=(u,v,t)=>[s*(ex+R*(t*lateral-u*forward)),ey+R*(v-.094*u),ez+R*(t*forward+u*lateral)];
    const pupilW=goat?.59:fox?.277:small?.55:.403,pupilH=goat?.162:fox?.58:small?.566:.361;
    const rings=[[0,0,0x080608],[pupilW,pupilH,0x0b090a],[pupilW+.031,pupilH+.031,0x41230f],
      [.632,.627,iris],[.696,.684,iris],[.757,.729,0x251714],[.82,.82,ink],[.916,.916,0x1e1210],[.99,.99,ink]];
    zone(1,()=>{
      const n=36;
      for(const [k,[w,h,c]] of rings.entries()){
        const start=pos.length/3;
        for(let j=0;j<n;j++){
          const a=j*TAU/n,u=w*cos(a),v=h*sin(a);
          const [x,y,z]=lens(u,v,sqrt(max(0,1-u*u-v*v)));
          const striae=(k===3||k===4)?.92+.22*sin(13*a)+.091*sin(7*a):1;
          vertex(b,x*L,hy+y*L,hz+z*L,c,striae*(1-.55*max(0,v)));
        }
        if(k)link(start-n,n,s<0);
      }
      const [x,y,z]=lens(.205,.299,.936);
      oval(b,0xd5d8cd,x,y,z,.068*R,.06*R,.069*R,9);
    });
    // Lid folds recess into the skull at the corners. The orbital crease
    // stays attached to the head while a blink closes the dark waterline.
    for(const d of sides){
      const edge=[],fold=[];
      for(let j=0;j<=18;j++){
        const a=PI*j/18,u=.881*cos(a),v=d*aspect*sin(a)*(small?1:.97-.164*abs(u));
        const t=sqrt(max(0,1-u*u-v*v));
        edge.push([...lens(u,v,t-.052),R*(.039+.118*sin(a))]);
        fold.push([...lens(u*1.12,v*1.24,t-.252),R*(.103+(d>0?.171:.132)*sin(a))]);
      }
      stroke(head,d>0?[dorsal,ink,.71]:[dorsal,cream,small?.21:.078],fold,11);
      zone(4,()=>stroke(b,d>0?ink:soot,edge,9));
      if(d>0&&!small)zone(4,()=>{
        for(let j=0;j<10;j++){
          const v=(j+1)/12,a=PI*v,u=.81*cos(a),h=aspect*sin(a)*.97;
          const t=sqrt(max(0,1-u*u-h*h));
          stroke(b,ink,[[...lens(u,h,t),R*.025],[...lens(u-.11,h+.056,t+.231),R*.018],
            [...lens(u-.29,h+.249,t+.389+random()*.15),0]],4);
        }
      });
    }
  }

  // A continuous rolled rim surrounds a recessed pinna. This avoids
  // intersecting inside/outside tubes and keeps the tips translucent.
  for(const {s,e} of ears){
    const n=26,rows=15;
    const W=earH*(rabbit?.172:squirrel?.354:goat?.313:boar?.489:.463);
    const sets=small?[.28,.62,.95,1,.79,.56,0]:goat?[.33,.86,1,.91,.71,.42,0]:[.46,1,.99,.86,.618,.354,0];
    for(let i=0;i<=rows;i++){
      const t=i/rows,k=min(5,Math.floor(t*6)),w=W*(sets[k]+(sets[k+1]-sets[k])*(t*6-k));
      const start=pos.length/3;
      for(let j=0;j<n;j++){
        const a=j*TAU/n,u=cos(a),v=sin(a);
        const cup=unit(1.25-2.13*u*u)*unit((t-.05)*7)*unit((.94-t)*9);
        const inset=v<0&&cup>.01;
        const x=e.x+w*u+s*earH*(goat?.068:.05)*sin(PI*t);
        const y=e.y+earH*(t*(boar?1.27:fox?1.219:1.08)-.09);
        const z=e.z-earH*(.119*t*t+.039*t)+w*(.216*(1-abs(u))-.323*v-(v<0?.374*cup:0));
        const rim=fox?0x42231a:boar?dorsal:rabbit?0x4d362d:coat;
        const pink=rabbit?0xb16b5f:goat?0xa47564:fox?0x6d4033:0x80443a;
        const c=inset?[0xc2a380,pink,cup]:v>0&&(fox||boar)||t>.797&&(small||fox)?rim:[coat,dorsal,unit(.33+v*.243)];
        vertex(e,x,y,z,c,.93-.34*cup*(inset?1:0)+.18*t);
        types[pos.length/3-1]=2;
      }
      if(i)link(start-n,n);
    }
    // Red squirrels have a spray of dark hairs at the ear tips.
    if(squirrel)for(let j=0;j<64;j++){
      const u=(random()-.5)*.91,t=.66+random()*.091;
      const x=e.x+.97*W*u,y=e.y+earH*t,z=e.z-earH*.099+W*.09;
      const h=earH*(.276+random()*.318);
      const r=W*.022;
      tube(e,j%3?dorsal:coat,[[x,y,z,r],[x+W*u*.18,y+h*.63,z-.12*h,r*.72],
        [x+W*u*.29,y+h,z-h*(.17+random()*.29),0]],4);
    }
  }

  const D=drop/L;
  const leather=boar?0x694339:goat?0x43302c:rabbit?0x8f5a4e:squirrel?0x553228:0x211b19;
  const W=boar?.171:goat?.146:fox?.102:rabbit?.094:.087;
  const U=boar?.133:goat?.079:fox?.067:.055;
  const Y=-D+(boar?.018:goat?.055:fox?.049:.033);
  const Z=boar?1.053:small?1.018:1.027;
  // A flat, lobed rooting disk for wild boar. The others narrow at the
  // philtrum and carry a separate pair of soft whisker pads.
  zone(1,()=>{
    const n=34;
    const rows=boar?[[-.169,.87],[-.081,1.01],[-.028,1.065],[-.009,1],[.001,.815],[.005,.52],[.006,0]]:
      [[-.095,.55],[-.062,.951],[-.036,1.026],[-.009,.87],[.004,.611],[.012,0]];
    for(const [i,[q,f]] of rows.entries()){
      const start=pos.length/3;
      for(let j=0;j<n;j++){
        const u=cos(j*TAU/n),v=sin(j*TAU/n);
        const x=W*f*u*(boar?1:1+.26*v);
        const y=Y+U*f*(v+.083*abs(u));
        const z=Z+q-(boar?.007:.022)*u*u*f;
        vertex(head,x*L,hy+y*L,hz+z*L,[leather,ink,unit(.18-.28*v)],.851+.11*random());
      }
      if(i)link(start-n,n);
    }
    for(const s of sides){
      const x=W*(boar?.426:.64),y=Y+U*(boar?.104:.148);
      const z=Z+(boar?.003:-.008);
      if(boar)oval(head,0x291914,x*s,y,z-.002,W*.249,U*.381,.006,18);
      oval(head,0x0d0808,x*s,y,z+(boar?.006:.002),W*(boar?.199:.219),U*(boar?.282:.289),boar?.004:.012,18);
      if(!boar)stroke(head,[leather,ink,.467],[[s*x,y-U*.13,z+.003,U*.101],
        [s*W*.774,y-U*.141,z-.011,U*.084],[s*W*.876,y-U*.35,z-.029,0]]);
    }
  });
  const jawTone=boar?dorsal:fox?0xd7c4a8:goat?0xb2997f:0xc7af90;
  const width=boar?.172:rabbit?.222:goat?.176:squirrel?.209:.142;
  const bottom=goat?.173:boar?.144:fox?.111:small?.167:.125;
  stroke(jaw,(k,u)=>[jawTone,soot,unit(.231+u*.38)],[
    [0,-.166,.203,.107,.093],[0,-.213,.401,width*1.064,.134],[0,-D-bottom*.403,.64,width*.951,.104],
    [0,-D-bottom*.691,.813,width*.85,.074],[0,-D-bottom*.742,.932,width*.577,.052],[0,-D-bottom*.68,.97,0,0]],22);
  for(const s of sides){
    const pad=small?0xbda686:fox?0xb89a7b:goat?0xaa957d:0x6d5140;
    if(!boar){
      oval(head,(j,y)=>[pad,coat,unit((fox?.58:.23)+.46*y)],s*width*(fox?.361:.438),-D-.017,.854,width*(fox?.566:.663),bottom*.69,.144,21);
    }
    zone(4,()=>{
      const p=(u,v,z,r)=>[s*width*u,-D-bottom*v,z,r];
      stroke(jaw,soot,[p(.929,.479,.584,0),p(.928,.531,.707,.008),p(.829,.545,.813,.009),
        p(.776,.617,.904,.009),p(.392,.562,.961,.006),p(.05,.534,.986,0)]);
      stroke(head,soot,[p(.062,.115,.995,.009),p(.043,.23,1,.007),p(.064,.481,.988,0)]);
      for(let j=0;j<(goat?10:boar?9:19);j++){
        const k=j%5,v=Math.floor(j/5);
        const z=.804+k*.032+random()*.009,y=-D+.034-v*.027+random()*.005,x=width*(1.037-.019*(k-2)**2);
        const len=(small?.478:fox?.368:.137)*(.54+.67*random()),rise=(.49-.313*v)*len;
        const r=small?.00166:.00124;
        if(!boar)oval(head,[pad,soot,.697],s*x,y,z,r*2,r*2,r*1.83,6);
        stroke(head,j%3?0x684c37:0xb89977,[[s*.94*x,y,z,r],[s*(x+.291*len),y+rise*.416,z+.053*len,r*.79],
          [s*(x+.691*len),y+rise*.856,z-(.286-.078*k)*len,r*.47],
          [s*(x+len),y+rise-.109*len,z-(.68-.12*k)*len,0]],4);
      }
    });
    if(boar&&!young)zone(3,()=>{
      const size=cfg.variant==='male'?1:.603;
      const path=[];
      for(let j=0;j<=22;j++){
        const t=j/22,r=size*.051*(1-t)**.683;
        path.push([s*(.152+.151*sin(t*1.963)),-.353+size*(-.021+.093*t+.253*t*t),.71+.108*sin(2.68*t),r,r*1.16]);
      }
      stroke(head,j=>[0x8d6445,0xdac69b,unit(j*.162)],path,15);
      stroke(head,0x897157,[[s*.156,-.319,.692,.036],[s*.205,-.326,.721,.023],[s*.243,-.327,.77,0]],14);
    });
  }
}
