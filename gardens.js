import * as T from 'three';
import {lightField} from './lamps.js';
import {smallholdings} from './homesteads.js';
import {weavePlants,plantShadows} from './foliage.js';

// The east garden fills the narrow walled plot between the priory and inn.
// Planters, roses and fruit trees share one local batch per planting area.
export function createGardens(scene,land){
  const {PI,sin,cos,hypot}=Math, turns=2*PI, signs=[-1,1];
  let seed=8997;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const r=(a,b)=>a+(b-a)*random(),pick=palette=>palette[Math.floor(random()*palette.length)];
  const move=([x,y,z],dx,dy,dz)=>[x+dx,y+dy,z+dz];
  const polar=(p,a,d,h)=>move(p,d*cos(a),h,d*sin(a));
  const mix=(p,q,t)=>p.map((v,i)=>v+(q[i]-v)*t);
  const unit=v=>{const d=hypot(...v)||1;return v.map(x=>x/d);};
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const leaves=[0x4f7428,0x588634,0x497233,0x719335,0x789948,0x396631];
  const flowers=[0xffefe1,0xb4153d,0xe53659,0xec517b,0xffada2];
  const wood=[0x875636,0x72442b,0x805139,0x794639];
  const stone=[0x978575,0xa69c88,0x857971,0x938976,0xb5a587];
  const ivy=[0x41611b,0x345525,0x426933,0x779633];
  const surface=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.89});
  lightField(surface);
  weavePlants(surface);
  const flex=[];
  let positions=[],colors=[],index=[],uv=[];
  // Use the same weathered wood and masonry as the cottages. The separate
  // textured buffers also keep the original UV scale on narrow boards.
  const timber=scene.getObjectByName('River town · wood')?.material;
  const rock=scene.getObjectByName('River town · stone')?.material;
  const planks=[[],[],[],[]],slabs=[[],[],[],[]];
  let plants;
  function begin(pile){
    plants=[positions,colors,index,uv];
    [positions,colors,index,uv]=pile;
  }
  function end(){[positions,colors,index,uv]=plants;}
  const swatches=new Map(),plots=[];
  function v(p,hex,k=1,bend=0){
    if(!swatches.has(hex))swatches.set(hex,new T.Color(hex));
    const c=swatches.get(hex);
    colors.push(c.r*k,c.g*k,c.b*k);
    if(bend)flex.push(positions.length,bend);
    positions.push(...p);return positions.length/3-1;
  }
  function finish(name,reach,mat=surface){
    if(!index.length)return;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    if(uv.length)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(index);g.computeVertexNormals();g.computeBoundingSphere();
    const mesh=new T.Mesh(g,mat);
    if(plantShadows(mat)){
      const weights=new Uint16Array(positions.length);
      for(let j=0;j<flex.length;j+=2){
        const i=flex[j];
        weights[i]=65535*flex[j+1];weights[i+1]=54900;weights[i+2]=44500;
      }
      g.setAttribute('plantFlex',new T.BufferAttribute(weights,3,true));
      mesh.customDepthMaterial=plantShadows(mat);
      flex.length=0;
    }
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.name='Garden · '+name;
    scene.add(mesh);
    plots.push({mesh,reach:reach+g.boundingSphere.radius,center:g.boundingSphere.center});
    positions=[];colors=[];index=[];uv=[];
  }
  function quad(a,b,c,d){index.push(a,b,c,a,c,d);}
  function rod(a,b,R,r2,tint,n=5){
    const segment=b.map((q,i)=>q-a[i]),axis=unit(segment),t=unit(cross(axis,Math.abs(axis[2])>.92?[0,1,0]:[0,0,1])),u=cross(axis,t);
    const textured=R>.026;
    if(textured)begin(planks);
    const start=positions.length/3;
    // Map the grain along the pole, even on the horizontal garden rails.
    const bottom=(a[1]-.42*R)/1.56,top=bottom+(hypot(...segment)+.42*R+.48*r2)/1.56;
    for(let j=0;j<n+Number(textured);j++){
      const angle=turns*j/n,off=t.map((q,k)=>q*cos(angle)+u[k]*sin(angle));
      const m=start+j*2,next=start+((j+1)%n)*2;
      if(textured){
        v(a.map((x,k)=>x+off[k]*R-axis[k]*R*.42),0xb59c84,.73);
        v(b.map((x,k)=>x+off[k]*r2+axis[k]*r2*.48),0xc7af9d);
        uv.push(angle*R/1.56,bottom,angle*R/1.56,top);
        if(j<n)quad(m,m+2,m+3,m+1);
      }else{
        v(a.map((x,k)=>x+off[k]*R),tint,.62);v(b.map((x,k)=>x+off[k]*r2),tint);
        quad(m,next,next+1,m+1);
      }
    }
    if(R>.036&&r2>0){
      // Split the sawn end from the cylindrical chart. Reusing the side
      // vertices gives every cap triangle zero UV area and a tilted normal.
      const cap=positions.length/3;
      for(let j=0;j<n;j++){
        const src=(start+j*2+1)*3,angle=turns*j/n;
        v([positions[src],positions[src+1],positions[src+2]],0xc7af9d);
        uv.push(b[0]+r2*cos(angle)/1.56,b[2]+r2*sin(angle)/1.56);
      }
      for(let j=1;j<n-1;j++)index.push(cap,cap+j,cap+j+1);
    }
    if(textured)end();
  }
  function board(p,w,h,d,col,yaw=0){
    const soil=col===0x493425;
    if(!soil)begin(planks);
    const vertex=(x,y,z,k)=>{
      if(!soil){
        const u=.72*(x-z)+p[0],v=.66*y+p[2]+.22*(x+z);
        uv.push(...(h>Math.max(d,w)?[u,v]:[v,u]));
      }
      return v(move(p,x*cos(yaw)+z*sin(yaw),y,z*cos(yaw)-x*sin(yaw)),col,k*(soil?1:2.28));
    };
    const corners=[];
    for(const s of signs)for(const t of signs)corners.push([s*w/2,t*d/2]);
    for(let i=0;i<4;i++){
      const [x,z]=corners[[0,1,3,2][i]],[X,Z]=corners[[1,3,2,0][i]];
      quad(vertex(x,0,z,.56),vertex(X,0,Z,.59),vertex(X,h,Z,.95),vertex(x,h,z,1));
    }
    quad(vertex(-w/2,h,-d/2,.88),vertex(-w/2,h,d/2,.97),vertex(w/2,h,d/2,1),vertex(w/2,h,-d/2,.92));
    if(!soil)end();
  }
  // Non-uniform cut stone with a dark footing and chipped top edge.
  function block(x,y,z,w,h,d,top=false){
    begin(slabs);
    const p=[x,y,z],a=positions.length/3,c=pick(stone),trim=.075;
    const ring=[[-w*.5+trim,-d*.5],[w*.5-trim,-d*.5],[w*.5,-d*.5+trim],[w*.5,d*.5-trim],
      [w*.5-trim,d*.5],[-w*.5+trim,d*.5],[-w*.5,d*.5-trim],[-w*.5,-d*.5+trim]];
    const center=v(move(p,0,h+.006,0),c,1.06);
    for(let j=0;j<8;j++){
      const [X,Z]=ring[j],t=a+1+j*3,n=a+1+((j+1)%8)*3;
      v(move(p,X,0,Z),c,.36);
      v(move(p,X,h-.039,Z),c,r(.69,.91));
      v(move(p,X*.92,h+r(-.009,.009),Z*.87),top&&random()<.23?0x899137:c,r(.79,1.09));
      quad(t,t+1,n+1,n);quad(t+1,t+2,n+2,n+1);index.push(t+2,center,n+2);
    }
    for(let i=a*3;i<positions.length;i+=3){
      const X=positions[i],Y=positions[i+1],Z=positions[i+2];
      uv.push(X*.59+Z*.31,Z*.42+Y*.54-X*.08);
      for(let j=0;j<3;j++)colors[i+j]*=1.86;
    }
    end();
  }
  function berry(p,radius,tint,stretch=1,n=6){
    const bottom=v(move(p,0,-radius*stretch,0),tint,.45);
    const top=v(move(p,0,radius*stretch,0),tint,1.15);
    for(let i=0;i<n;i++){
      const a=turns*i/n,m=bottom+2+i*2,q=bottom+2+((i+1)%n)*2;
      v(polar(p,a,radius*.95,-.43*radius*stretch),tint,.7);
      v(polar(p,a,radius*.88,.43*radius*stretch),tint,1.08);
      index.push(bottom,m,q,top,q+1,m+1);quad(m,m+1,q+1,q);
    }
  }
  // A folded blade with a raised midrib and tapered base. Leaves and petals
  // can be bowed independently of the direction of their supporting stems.
  function blade(p,a,d,h,w,col,bow=.027,glow=1){
    const tip=polar(p,a,d,h),mid=polar(p,a,d*.51,h*.54+bow);
    const m=v(p,col,.48*glow);
    const flexMid=.058*d;
    v(polar(mid,a-PI/2,w,-w*.24),col,.92*glow,flexMid);
    v(mid,col,1.13*glow,flexMid);
    v(polar(mid,a+PI/2,w,-w*.27),col,.82*glow,flexMid);
    v(tip,col,glow,.175*d);index.push(m,m+1,m+2,m,m+2,m+3,m+1,m+4,m+2,m+2,m+4,m+3);
  }
  function cluster(p,s,n=8,colors=leaves){
    for(let k=0;k<n;k++)blade(p,2.4*k+r(-.25,.25),s*r(.61,1),s*r(-.37,.69),s*r(.14,.32),pick(colors),s*.18);
  }
  function bloom(p,s,col,rose=false){
    const tilt=r(.17,.83),a0=r(0,turns);
    for(let whorl=0;whorl<=(rose?2:0);whorl++){
      const n=(rose?7:5)-whorl,R=s*(1-.29*whorl);
      for(let i=0;i<n;i++){
        const a=turns*i/n+whorl*.54+a0;
        const H=(rose?.41+.15*whorl:.18)*s-R*tilt*sin(a);
        const m=v(move(p,0,s*.09*whorl,0),col,.28);
        const edge=polar(p,a,R*.79,H*.79);
        v(polar(edge,a-PI*.5,.38*R,.034*R),col,.81,.076*R);
        v(polar(p,a,.64*R,H*.53-.11*R),col,.57,.059*R);
        v(polar(edge,a+PI*.5,.43*R,.045*R),col,.97,.076*R);
        v(polar(p,a,R,H),col,1.2,.12*R);
        index.push(m,m+1,m+2,m,m+2,m+3,m+1,m+4,m+2,m+2,m+4,m+3);
      }
    }
    if(!rose)berry(move(p,0,.009,0),.24*s,0xffb734,.67,4);
  }
  function roseBush(x,z,h,col){
    const root=[x,5,z];
    for(let j=0;j<7;j++){
      const p=polar(root,j*2.4,r(.05,.28),.015);
      cluster(p,r(.23,.35),9,ivy);
      cluster(move(p,0,.157,0),.238,6,leaves);
    }
    for(let i=0;i<11;i++){
      const a=2.4*i,p=polar(root,a,r(.14,.52),h*r(.53,1.04));
      const knee=polar(root,a,r(.14,.25),.39*h);
      rod(root,knee,.019,.012,0x4e521c,4);rod(knee,p,.014,.008,0x547828,4);
      for(let j=0;j<4;j++){
        const q=mix(knee,p,j/4);cluster(q,r(.13,.22),6);
        if(j===2&&random()<.56){
          const bud=polar(q,a,.125,.073);rod(q,bud,.007,.004,0x516826,3);
          bloom(bud,r(.05,.09),col,true);
        }
      }
      bloom(p,r(.056,.097),col,true);
      cluster(mix(root,knee,.87),.25,7);
    }
  }
  // Low dry stone walls support creeping ivy at the gate and orchard.
  function wall(x,z,n){
    for(let row=0;row<4;row++){
      const offset=row%2*.5;
      for(let i=0;i<n+offset;i++){
        const inset=(row%2&&(i===0||i===n))?.5:1;
        block(x+Math.max(.16,Math.min(n*.66-.16,(i+.5-offset)*.66)),4.945+.221*row,z+r(-.022,.022),.66*inset-.012,.225,row===3?.47:.405,row===3);
      }
    }
    for(let j=0;j<n*1.65;j++){
      const X=x+r(.11,n*.66-.11),l=r(.22,.78);
      const crest=[X,5.854,z+.18];
      cluster(crest,.22,9,ivy);
      let prev=crest;
      for(let k=1;k<7;k++){
        const q=[X+.079*sin(k*1.4+j),5.855-l*k/6,z+.28+.035*cos(k)];
        rod(prev,q,.009,.007,0x43561a,3);
        for(const s of signs){
          const a=.5*PI+s*.89;
          blade(q,a,.106,-.112,.061,pick(ivy),.022);
          for(const sign of signs)blade(q,a+sign*.54,.093,-.056,.037,pick(ivy),.015);
        }
        prev=q;
      }
    }
  }
  function pottingBed(x,z,crop){
    const y=5.23;
    board([x,4.97,z],1.56,.254,3.52,0x493425);
    for(const s of signs){
      for(let k=0;k<2;k++)board([x+.807*s,4.984+.133*k,z],.083,.13,3.62,pick(wood));
      board([x,4.98,z+1.782*s],1.71,.27,.083,pick(wood));
      for(const t of signs)board([x+.79*s,4.984,z+t*1.74],.142,.37,.14,0x6f4526);
    }
    for(let j=0;j<52;j++){
      const p=[x+r(-.71,.71),y-.009,z+r(-1.72,1.72)];
      berry(p,r(.024,.064),pick([0x584132,0x624131,0x342519,0x554034]),.56,4);
    }
    const cols=crop==='cabbage'?3:4,rows=cols===3?7:9;
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
      const p=[x+((i+.5)/cols-.5)*1.57+r(-.027,.027),y-.025,z+((j+.5)/rows-.5)*3.46+r(-.038,.038)];
      const s=r(.8,1.16);
      if(crop==='cabbage'){
        const center=move(p,0,.16*s,0);
        berry(center,.145*s,0xb4ca73,.91);
        for(let k=0;k<16;k++){
          const t=k/16,angle=k*2.4+i;
          blade(move(p,0,.12*t,0),angle,s*(.32-.245*t),s*(.10+.12*t),s*(.135-.071*t),
            t<.4?pick([0x55813f,0x457549,0x38704c]):t<.78?0x83ad5c:0xb1c860,.037+.064*t);
        }
      }else if(crop==='lavender'){
        cluster(p,.25*s,13,[0x78905e,0x718b6c,0x779457]);
        for(let k=0;k<6;k++){
          const a=k*2.4+j,q=polar(p,a,s*r(.05,.21),s*r(.35,.55));
          rod(p,q,.008,.002,0x7e9256,3);
          const c=pick([0x9268cc,0x8e63c6,0xb289f4,0x6751af]);
          for(let tier=0;tier<3;tier++){
            const v=mix(q,p,tier*.094);
            blade(v,a,.027,.072,.026,c,.011);
            blade(v,a+PI,.023,.063,.024,c,.008);
          }
        }
      }else if(crop==='chard'){
        for(let k=0;k<10;k++){
          const a=k*2.4,t=polar(p,a,r(.019,.09),s*r(.065,.26));
          rod(p,t,.014,.01,pick([0xb41c3b,0xeb7542,0xf9ac29]),3);
          blade(t,a,s*r(.096,.183),s*r(.134,.272),.076,pick([0x416738,0x3a6631,0x58783c]),.074);
        }
      }else{
        const c=crop==='sage'?[0x819352,0x8eaf7c,0x5e915d]:[0x567d2e,0x80a747,0x708c33];
        cluster(p,.24*s,11,c);
        const q=move(p,0,.25*s,0);
        rod(p,q,.014,.008,c[0],4);cluster(q,.15*s,9,c);
        if(crop==='calendula'){
          const tip=polar(q,r(0,turns),.073,.116);
          rod(q,tip,.009,.005,0x658541,3);bloom(tip,.082*s,pick([0xff972a,0xffc72e,0xf86a22]));
        }
      }
    }
  }
  function arbor(x,z){
    // A pair of vines trained along each end post, with grapes beneath.
    const h=7.52;
    for(const s of signs){
      const X=x+s*1.11;
      board([X,h,z],.14,.17,3.67,0x7c5539);
      for(const dz of [-1.37,1.37]){
        const Z=z+dz;
        board([X,4.95,Z],.151,2.62,.151,0x78553e);
        block(X,4.98,Z,.32,.285,.32);
        rod([X,6.97,Z],[X-s*.54,7.62,Z],.079,.067,0x734a2a,5);
        for(let vine=0;vine<2;vine++){
          let p=[X+s*.145,5,Z];
          for(let j=1;j<=22;j++){
            const a=vine*PI+j*.63;
            const q=move([X,5,Z],.115*cos(a)-s*Math.max(0,j-16)*.186,Math.min(2.77,j*.167),.124*sin(a));
            rod(p,q,.023,.02,0x544126);
            cluster(q,r(.17,.29),6);
            p=q;
          }
        }
      }
      for(let i=0;i<3;i++)board([X,5.66+i*.62,z],.072,.08,2.74,0x80553a);
      for(let j=0;j<9;j++){
        const Z=z-1.29+j*.32;
        let p=[X,5,Z];
        for(let i=0;i<10;i++){
          const t=[X+.14*cos(i+j),5.26+i*.28,Z+.099*sin(i*.93+j)];
          rod(p,t,.018,.014,0x64422b,4);cluster(t,.25,8);
          p=t;
        }
      }
    }
    for(let j=0;j<7;j++){
      const Z=z+(j-3)*.498;
      board([x,h+.13,Z],2.953,.134,.116,0x825739);
      for(let k=0;k<16;k++){
        const X=x+r(-1.37,1.37);
        cluster([X,h+r(.19,.34),Z+r(-.18,.18)],.29,9);
        if(k<4){
          const p=[X,h+.11,Z];
          const end=move(p,.039,-r(.16,.38),.04);
          rod(p,end,.01,.007,0x638237,3);
          for(let i=0;i<12;i++)berry(polar(end,2.4*i,.068*(1-i/13),-i*.017),r(.022,.033),pick([0x593b69,0x443053,0x725884]),1.13,5);
        }
      }
    }
  }
  const axis=-142.32;
  arbor(axis,34.37);
  for(let i=0;i<14;i++){
    const z=39-i*1.41;
    for(const s of signs)block(axis+s*.395,4.909,z+r(-.03,.03),.748,.127,1.323);
  }
  for(let i=0;i<3;i++){
    pottingBed(axis-2.12,29.99-i*4.6,['lavender','chard','calendula'][i]);
    pottingBed(axis+2.12,29.99-i*4.6,['cabbage','sage','cabbage'][i]);
  }
  wall(axis-4.46,36.37,5);wall(axis+1.15,36.37,5);
  wall(axis-4.46,18.47,5);wall(axis+1.15,18.47,5);
  for(const s of signs)for(let i=0;i<3;i++)roseBush(axis+s*(1.71+i*.927),35.67,r(.92,1.51),flowers[(i+3)%5]);
  finish('Walled kitchen garden',157);
  for(const s of signs){
    wall(s<0?-160.06:-150.46,41.39,5);
  }

  // The inn and cottages already have planter boxes on their upper floor.
  // Dress those boxes and add baskets under the bare windows in the gables.
  for(const [x,z,w,d,a] of [[-132,35,10.39,11.56,.06],[-93,36,9.03,10.7,-.09],[-70,34,10.23,12,.09],
    [-126,69,9.31,11.59,PI-.04],[-146,70,10.24,11.5,PI+.18],[-98,87,9.82,11.04,.42*PI],[-66,69,10.47,11.9,PI-.09]]){
    const at=(u,y,b)=>[x+u*cos(a)+b*sin(a),5+y,z+b*cos(a)-u*sin(a)];
    for(const j of [-1,0,1,2]){
      const gable=j===2,X=gable?0:j*(w+.46)/3,H=gable?6.435:3.995,D=d*.5+(gable?.59:.764);
      if(gable){
        board(at(X,H-.224,D),1.23,.25,.36,0x7f472e,a);
        for(const s of signs)board(at(X+.493*s,H-.248,D),.073,.305,.39,0x343539,a);
      }
      for(let i=0;i<11;i++){
        const u=X+(i-5)*.10;
        const p=at(u,H,D+.06);
        const q=move(p,.03,r(.16,.31),0);
        rod(p,q,.008,.003,0x536b1d,3);cluster(q,.151,6);
        bloom(q,.087,pick(flowers));
        if(i%3===1){
          let prev=p;
          for(let k=0;k<5;k++){
            const t=at(u+.054*sin(k),H+.034-k*.093,D+.273+.05*sin(k));
            rod(prev,t,.009,.005,0x426022,3);cluster(t,.105,5,ivy);
            prev=t;
          }
        }
      }
    }
  }
  finish('Window gardens',124);

  const sprays=[];
  const canopy=scene.getObjectByName('Woodland • 6 / 0')?.material.map;
  // Orchard fruit have a stem socket and a broad shoulder, with the pear
  // narrowing to a neck above its belly. Apple skin grades from gold to red.
  function fruit(p,pear){
    const col=pear?pick([0xa6b548,0xc8b74c,0xb6ab3c]):pick([0xb72812,0xd44816,0xc72b20]);
    const profile=pear?[[-1,.38],[-.66,.91],[-.18,1],[.42,.63],[1.12,.36],[1.34,.22]]:
      [[-.86,.46],[-.48,.87],[.19,1],[.64,.84],[.88,.51]];
    const s=r(.059,.082),N=8,top=v(move(p,0,s*(pear?1.34:.67),0),0x6d541d);
    const base=v(move(p,0,-s*.91,0),0x765421);
    for(let j=0;j<profile.length;j++){
      const [y,w]=profile[j];
      for(let i=0;i<N;i++){
        const a=turns*i/N,m=top+2+j*N+i,n=top+2+j*N+(i+1)%N;
        v(polar(p,a,w*s,s*(y+.049*cos(a*5))),i===2&&!pear?0xd87b28:col,.81+y*.31);
        if(j===0)index.push(base,m,n);
        else quad(m-N,m,n,n-N);
        if(j===profile.length-1)index.push(m,top,n);
      }
    }
    blade(move(p,0,s*1.33,0),r(0,turns),.125,.019,.042,0x648330,.016);
  }
  function fruitTree(x,z,pear){
    const base=[x,land.heightAt(x,z)-.05,z],col=pear?0x706047:0x674738;
    const lean=r(-.16,.16),b=move(base,.06,.49,lean),c=move(base,lean,1.13,.07);
    rod(base,b,.221,.148,col,10);rod(b,c,.175,.13,col,9);
    const direction=r(0,turns);
    for(let i=0;i<7;i++){
      const a=i*2.4+direction;
      rod(move(base,0,r(.22,.35),0),polar(base,a,r(.36,.51),-.013),.087,.043,col,6);
      const joint=polar(c,a,r(.52,.74),.32+i*.119);
      const elbow=polar(mix(c,joint,.53),a+PI/2,r(-.16,.16),r(-.08,.12));
      rod(c,elbow,.093,.078,col,7);
      rod(elbow,joint,.081,.048,col,7);
      for(let j=0;j<4;j++){
        const theta=a+j*.63-.94;
        const end=polar(joint,theta,(pear?.64:1.12)*r(.57,1.23),r(.16,.73)+(pear?.31:0));
        rod(joint,end,.046,.017,col);
        if(canopy)sprays.push([mix(joint,end,.21),move(end,0,.084,0),theta]);
        for(let k=0;k<6;k++){
          const u=theta+k*2.4;
          const tip=polar(end,u,r(.21,.57),r(.194,.729)+(pear?.23:0));
          rod(end,tip,.017,.008,col,4);
          if(canopy)sprays.push([end,tip,u]);
          cluster(tip,.193,canopy?4:12);
          if(k%3===0){
            const stem=polar(mix(end,tip,.51),u,.06,-.153);
            rod(mix(end,tip,.51),stem,.006,.004,0x4e3a31,3);
            fruit(stem,pear);
          }
        }
      }
    }
    for(let j=0;j<24;j++){
      const p=polar(base,j*2.4,r(.21,j>11?.52:1.34),.056);cluster(p,.26,6);
      if(j%6===1)fruit(move(p,.18,.065,0),pear);
    }
  }
  for(const [x,z,pear] of [[-153,82,0],[-146.75,82.23,1],[-140.83,81.97,0],[-152.74,87.54,1],[-146.71,87.72,0],[-141,87.56,1],[-151.52,93.02,0],[-140.68,93.3,0]])fruitTree(x,z,pear);
  wall(-154.64,78.77,7);wall(-147.53,78.77,9);
  finish('Apple and pear orchard',247);
  smallholdings(land,{
    move,polar,mix,v,quad,rod,board,berry,blade,cluster,bloom,block,finish,rock,
    tri:(a,b,c)=>index.push(a,b,c),
    mapped(p,c,k,u,w){uv.push(u,w);return v(p,c,k);}
  });
  begin(slabs);finish('Stonework',194,rock);end();
  begin(planks);finish('Arbor and orchard wood',410,timber);end();
  const orchardFrame=plots[plots.length-1];
  // Reuse the broadleaf branch texture from the island's woodland atlas.
  if(canopy){
    for(const [p,q,a] of sprays){
      const t=mix(p,q,1.49),w=r(.294,.425),off=a+PI/2+r(-.36,.36);
      const start=positions.length/3,c=pick([0xcad9be,0xc5edca,0xe9ffda,0xfffbc0]);
      for(const side of [-1,0,1]){
        const drop=-Math.abs(side)*.168;
        v(polar(p,off,w*side,drop),c,.74);
        v(polar(t,off,w*side,drop),c,1.28,.092);
        uv.push(.25+side*.238,.987,.25+side*.238,.51);
      }
      quad(start,start+1,start+3,start+2);
      quad(start+2,start+3,start+5,start+4);
    }
    const orchardLeaves=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,map:canopy,alphaTest:.37});
    finish('Orchard foliage',410,weavePlants(orchardLeaves));
    // Keep orchard crowns and their trunks in the same plot.
    const crowns=plots[plots.length-1];
    crowns.center=orchardFrame.center;crowns.reach=orchardFrame.reach;
  }
  return {update(camera){
    for(const {mesh,center,reach} of plots)mesh.visible=center.distanceToSquared(camera.position)<reach*reach;
  }};
}
