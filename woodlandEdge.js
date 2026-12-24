import * as T from 'three';
import {weavePlants,plantShadows} from './foliage.js';
import {stream} from './pasturePlants.js';
import {nearbyTrees,orderedInstances} from './woodlandFlora.js';

const {PI,sin,cos,min,max,floor,abs,hypot}=Math,turn=2.39996323;
const lerp=(p,q,t)=>p.map((v,i)=>v+(q[i]-v)*t);
const project=([x,y,z],a,r,h=0)=>[x+r*cos(a),y+h,z+r*sin(a)];
const between=(u,v)=>v.map((x,i)=>x-u[i]);
const normal=p=>{const length=hypot(...p)||1;return p.map(v=>v/length);};
const across=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];

// Four different broken outlines per crown type. Branchlets are drawn in
// local coordinates and mapped over folded sprays at the tips of real boughs.
function sprays(pine){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const ctx=canvas.getContext('2d'),r=stream(pine?793:9154);
  function line(x,y,u,v,w,c){
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.lineWidth=w;ctx.strokeStyle=c;ctx.stroke();
  }
  ctx.lineCap='round';
  for(let n=0;n<4;n++){
    ctx.save();
    ctx.translate((n&1)*512+256,Math.floor(n/2)*512+493);
    line(0,0,0,-416,5,'#634934');
    for(let k=0;k<19;k++){
      const t=k/19,x=0,y=-393*t;
      const side=k%2?1:-1,dx=(1-.71*t)*(95+r()*124)*side,dy=-57-r()*67;
      line(x,y,x+dx,y+dy,3,'#554234');
      if(pine){
        for(let m=0;m<11;m++){
          const a=(m+.7)/11,u=x+dx*a,v=y+dy*a;
          const w=(m%2?-.16:.46)*dx,b=-.37*dy*(m%2?-1:1)-45;
          const a0=Math.atan2(b,w);
          line(u,v,u+w,v+b,1.6,'#43462a');
          for(let j=0;j<24;j++){
            const angle=a0+(j%2?-1:1)*(.26+.81*r());
            const length=11+16*r(),Y=v+b*j/24,X=u+w*j/24;
            const col=['#304928','#345c31','#4e7637','#678c43','#81934d','#a7b85b'][Math.min(5,Math.floor(3.5*r()+2*j/24))];
            line(X,Y,X+length*cos(angle),Y+length*sin(angle),2.5+1.65*r(),col);
          }
        }
      }else{
        for(let j=0;j<9;j++){
          const a=(j+.3)/9,px=x+a*dx,py=y+dy*a;
          const angle=Math.atan2(dy,dx)+(j%2?1:-1)*(.41+.87*r());
          const length=25+r()*53;
          ctx.save();ctx.translate(px,py);ctx.rotate(angle);
          ctx.beginPath();ctx.moveTo(0,0);
          ctx.bezierCurveTo(.32*length,.48*length,.62*length,.21*length,length,0);
          ctx.bezierCurveTo(.65*length,-length*.31,.32*length,-length*.37,0,0);
          ctx.fillStyle=['#415615','#688c21','#677f29','#7c9b32','#839b29','#9eaf47'][Math.floor(r()*6)];
          ctx.fill();
          line(0,0,.91*length,0,1.4,'#abb55a');
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  return texture;
}

function build(seed,kind,H,narrow){
  const r=stream(seed),pine=kind==='pine',snag=kind==='snag',bush=kind==='shrub';
  const palette=new T.Color();
  function builder(){
    const vertices=[],indices=[],colors=[],uv=[],flex=[];
    function point(p,col,shade,u,v,w=0,transmit=0){
      palette.setHex(col).multiplyScalar(shade);
      vertices.push(...p);colors.push(palette.r,palette.g,palette.b);
      uv.push(u,v);
      flex.push(w,transmit,.68*transmit);
      return vertices.length/3-1;
    }
    function quad(a,b,c,d){indices.push(a,b,c,b,d,c);}
    function finish(){
      const g=new T.BufferGeometry();
      g.setIndex(indices);
      g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
      g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      g.setAttribute('plantFlex',new T.Float32BufferAttribute(flex,3));
      g.computeVertexNormals();g.computeBoundingSphere();
      return g;
    }
    return {point,quad,finish};
  }
  const wood=builder(),leaf=builder();
  function stick(p,q,a,b,n=4,pale=snag){
    const dir=between(p,q),height=hypot(...dir),ax=normal(dir);
    const u=normal(across(ax,abs(ax[1])<.87?[0,1,0]:[1,0,0])),v=across(ax,u);
    const tint=pale?0xfff3e3:pine?0xb09c87:0xc5b597,stain=(.74+.39*r())*(pale?1.41:1);
    for(let i=0;i<=n;i++){
      const t=i*PI*2/n;
      const off=u.map((x,j)=>x*cos(t)+v[j]*sin(t));
      const at=(o,d)=>o.map((x,k)=>x+d*off[k]);
      const color=stain*(1+.17*sin(5*t));
      const f=.57*p[1];
      const j=wood.point(at(p,a),tint,color,i/n*.78,f);
      wood.point(at(q,b),tint,color*1.09,i/n*.78,f+height*.57);
      if(i)wood.quad(j-2,j,j-1,j+1);
    }
  }
  function spray(start,end,spread,slope,tint){
    const choice=floor(4*r());
    const v0=choice>=2?.5:0,u0=choice%2?.5:0;
    const a=Math.atan2(end[2]-start[2],end[0]-start[0])+PI*.5;
    for(let j=0;j<=2;j++){
      const t=j*.5,mid=lerp(start,end,t);
      if(j===1)mid[1]-=.14*spread;
      const size=spread*(j===1?.57:.49);
      for(const side of [-1,1]){
        const p=project(mid,a,side*size*cos(slope),side*size*sin(slope));
        const h=(.032+.072*t)*min(1,H*.35);
        const id=leaf.point(p,0xffffff,tint*(.78+.29*t),u0+.25+side*.247,v0+.005+.49*t,h,.77);
        if(j&&side===1)leaf.quad(id-3,id-2,id-1,id);
      }
    }
  }
  const foot=[0,-.16,0];
  const lean=r()*PI*2;
  const spine=t=>project(foot,lean+.31*sin(4*t),H*(.027*t+.009*sin(8*t)),H*t);
  if(!bush)for(let i=0;i<10;i++){
    const trunk=t=>H*(pine?.012:.014)*((1-t)**.82+.02+(t===0?.38:0));
    stick(spine(i/10),spine((i+1)/10),trunk(i/10),trunk((i+1)/10),9);
  }
  if(snag){
    for(let i=0;i<13;i++){
      const h=.25+.7*r(),p=spine(h),a=i*turn,length=H*(.064+r()*.116);
      const q=project(p,a,length*.54,length*.41);
      const end=project(q,a+.37,length*.36,length*r());
      stick(p,q,.054,.028);stick(q,end,.03,.01);
      if(r()>.49)stick(q,project(q,a-.6,length*.45,length*.29),.017,.001);
    }
    for(let i=0;i<7;i++)stick(spine(.93),project(spine(1),i*turn,H*.008,.071+.34*r()),.03,.001);
  }else if(pine){
    const bare=.29+r()*.094,levels=H>8?12:8;
    for(let k=-3;k<=levels;k++){
      const t=k/levels,az=k*turn+.81*r();
      const h=bare+(1-bare)*t;
      const extent=H*(narrow?.128:.175)*(.16+.84*(1-t)**.66);
      const n=k<0?3:4+floor(3*r());
      for(let j=0;j<n;j++){
        const a=az+j*PI*2/n+r()*.54,p=spine(h+.031*r());
        const length=extent*(.59+.51*r());
        const q=project(p,a,length*.57,length*(.23*t-.13));
        const e=project(q,a-.17+r()*.35,length*.47,length*(.04+.23*t));
        stick(p,q,H*.0027,H*.0014);
        if(k<0){stick(q,project(q,a-.35,.15,-.15),.012,.002);continue;}
        stick(q,e,H*.00144,.002);
        // Secondary fans on a sloping bough. A sparse upper crown and
        // irregular broken whorls leave bright pinholes between branches.
        const tint=.72+.46*t+.26*r();
        for(const side of [-1,1]){
          for(let f=0;f<3;f++){
            const origin=f===0?lerp(p,q,.48):f===1?q:lerp(q,e,.46);
            const L=(.67-.10*f)*length;
            const end=project(origin,a+side*(.41+r()*.6),L,(.07+t*.41-.32*r())*length);
            spray(origin,end,L*1.17,side*(.22+r()*.81),tint);
            if(f===1)stick(origin,lerp(origin,end,.75),H*.001,.0018,3);
          }
        }
        spray(q,project(e,a,.23*length,.09*length),length*.75,.21,tint*1.09);
        spray(q,project(e,a,.22*length,.12*length),length*.68,1.28,tint);
      }
    }
    for(let i=0;i<11;i++){
      const p=spine(.90+r()*.09),end=project(p,i*turn,.196*r(),.34+r()*.57);
      spray(p,end,.48,PI*.04,1.08);
    }
  }else{
    const limbs=bush?13:18;
    for(let j=0;j<limbs;j++){
      const t=j/limbs,a=j*turn+r()*.51;
      const p=bush?foot:spine(.19+.73*t);
      const length=H*(bush?.55+.52*r():.28+.18*r())*(1-.56*t);
      const q=project(p,a,length*.36,length*.37);
      const e=project(q,a+.14,length*.31,length*.31);
      stick(p,q,H*.0072,H*.004);stick(q,e,H*.004,H*.0017);
      for(let k=0;k<4;k++){
        const o=lerp(q,e,k/3),v=a+(k%2?-1:1)*(.54+.38*r());
        const b=project(o,v,length*(.17+r()*.22),(.16+.21*r())*length);
        stick(o,b,H*.0025,.002,3);
        const size=min(1.05,.36+.45*length);
        for(let f=0;f<3;f++){
          const end=project(b,v+(f-1)*1.57,size*(.45+.5*r()),size*(r()-.21));
          spray(lerp(o,b,.55),end,size*(.8+.16*r()),(r()-.5)*2.5,.62+.3*t+.26*r());
        }
      }
    }
    if(!bush)for(let j=0;j<9;j++){
      const end=project(spine(.95),j*turn,.33,.58*r());
      spray(spine(.91),end,.65,.2,.98);
    }
  }
  return {wood:wood.finish(),leaf:snag?null:leaf.finish()};
}

// Existing tree exclusion cells contain small dry shoulders outside the
// physical trunks. Only those portions of the cells are eligible for new
// woody growth. Reserve the animal spurs, the roads and the pond margins.
export function woodlandEdge(scene,land,woodland,trees,ecology){
  const group=new T.Group();
  group.name='Woodland margins';
  group.visible=false;
  scene.add(group);
  const nav=woodland.nav;
  let batches,locations=[],last=new T.Vector3(1e5,1e5,1e5);
  function init(){
    const mats=[true,false].map(pine=>weavePlants(new T.MeshLambertMaterial({
      map:sprays(pine),alphaTest:.31,vertexColors:true,side:T.DoubleSide,
    }),{fade:[115,146]}));
    const bark=new T.MeshStandardMaterial({...trees.oakBark,vertexColors:true,
      normalScale:new T.Vector2(.84,.84),roughness:.87,side:T.DoubleSide});
    function instance(geo,material,title,capacity){
      const obj=new T.InstancedMesh(geo,material,capacity);
      obj.count=0;obj.name=title;
      obj.castShadow=obj.receiveShadow=true;
      obj.instanceMatrix.setUsage(T.DynamicDrawUsage);
      if(material!==bark)obj.customDepthMaterial=plantShadows(material);
      group.add(obj);
      return obj;
    }
    batches=[['pine',13,true],['pine',11,false],['shrub',2.1],['oak',5.2],['snag',6]].map(([kind,H,narrow],index)=>{
      const {wood,leaf}=build(4537219+375*index,kind,H,narrow);
      wood.deleteAttribute('plantFlex'); // Branches use opaque bark shading, never leaf transmission.
      const capacity=kind==='shrub'?168:92;
      const meshes=[instance(wood,bark,kind+' · trunks and branches',capacity)];
      if(leaf)meshes.push(instance(leaf,mats[kind==='pine'?0:1],kind+' · sprays',capacity));
      return {meshes,H,capacity,list:[],slots:[]};
    });
    const rot=new T.Quaternion(),matrix=new T.Matrix4(),axis=new T.Vector3(0,1,0),vec=new T.Vector3();
    const clear=new Map(),key=(x,z)=>floor(x/5)+floor(z/5)*1024;
    function reserve(x,z,r){
      const id=key(x,z);
      if(!clear.has(id))clear.set(id,[]);
      clear.get(id).push({x,z,r});
    }
    for(const t of land.trees)reserve(t.x,t.z,nav.trunk(t)+.39);
    for(const p of land.ponds)for(const t of p.drinks){
      for(let i=0;i<=t.d;i+=.45)reserve(t.x+t.dx*i,t.z+t.dz*i,.74);
    }
    for(const t of woodland.habitat.foods)reserve(t.x,t.z,1.35);
    for(const r of [...woodland.habitat.ranges,...woodland.habitat.fields]){
      for(const t of r.trees)for(let i=0;i<t.d;i+=.61)reserve(t.x+t.dx*i,t.z+t.dz*i,.39);
      for(const t of r.water)for(let i=0;i<t.d;i+=.64)reserve(t.x+t.dx*i,t.z+t.dz*i,.51);
    }
    const rand=stream(891067);
    function sow(x,z,id,h,yaw,hue=1){
      if(nav.walkable(x,z)||land.trailAt(x,z)>.05||land.pondLevelAt(x,z))return false;
      if(!nav.open(x,z,min(.49,.18+h*.019)))return false;
      const y=land.heightAt(x,z);
      if(y<1.1||y>127)return false;
      const cell=nav.cell(x,z);
      // Leave at least the trunk radius clear inside the blocked square.
      if(max(abs(nav.x(cell)-x),abs(nav.z(cell)-z))>1.23-h*.018)return false;
      const k=key(x,z);
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
        const entries=clear.get(k+i+1024*j);
        if(!entries)continue;
        for(const p of entries)if((x-p.x)**2+(z-p.z)**2<(p.r+h*.025)**2)return false;
      }
      const scale=h/batches[id].H,aspect=.83+.38*rand();
      const offset=land.fineHeight?.(x,z)??y;
      rot.setFromAxisAngle(axis,yaw);
      matrix.makeRotationFromQuaternion(rot).scale(vec.set(scale*aspect,scale,scale*aspect));
      matrix.setPosition(x,offset-.032,z);
      locations.push({x,z,y,id,matrix:matrix.clone(),hue});
      reserve(x,z,.54+h*.038);
      return true;
    }
    // Keep the notch over the stag and the valley floor open. Pines on
    // either bank form discontinuous groups of different heights.
    const scenes=[
      [-217.5,787.5,0,15.8],[-217.5,785,1,12.6],[-217.5,787.5,3,5.8],
      [-217.5,785,2,2.45],[-217.5,787.5,2,1.83],
      [-195,775,0,15.8],[-195,777.5,2,2.62],[-195,775,3,5.21],
      [-180,777.5,0,15.7],[-180,775,1,12.1],[-180,777.5,3,6.2],
      [-180,775,2,2.15],[-180,777.5,2,2.04],
      [-177.5,795,0,14.8],[-180,797.5,1,10.5],[-177.5,797.5,2,2.46],
      [-177.5,795,3,4.64],[-177.5,795,2,2.38],[-180,797.5,2,1.58]
    ];
    for(const [x,z,id,h] of scenes)for(let i=0;i<30;i++){
      const a=rand()*PI*2,L=.79+.37*rand();
      if(sow(x+L*cos(a),z+L*sin(a),id,h,rand()*PI*2))break;
    }
    // Dry, open canopies recruit spindly pines; young oaks and mixed
    // brush thicken sheltered margins. A patchy field breaks up the line
    // of parent trees. nav.open excludes built districts individually.
    const site={};
    for(const t of land.trees){
      if(t.h<6||t.y<2||t.y>126||land.trailAt(t.x,t.z)>.02)continue;
      if(hypot(t.x+196,t.z-805)<72)continue;
      const {moisture,sun,slope,altitude}=ecology.sample(t.x,t.z,site);
      const drift=sin(.12*t.x+.069*t.z)+cos(.082*t.z-.039*t.x);
      const density=.20+.23*moisture+.24*sun+.103*drift-.12*slope;
      if(rand()>density*(hypot(t.x,t.z)<205?.48:1))continue;
      const pine=t.type==='pine'||rand()<.43*altitude;
      const id=rand()<.064+.08*slope?4:rand()<.53+.26*moisture?2:pine?(rand()<.37?0:1):3;
      const h=batches[id].H*(.39+.52*rand()+.14*sun-.075*altitude);
      const hue=.81+.32*rand()+.15*(.5-moisture);
      for(let j=0;j<5;j++){
        const a=rand()*2*PI,d=1.1+1.24*rand();
        if(sow(t.x+cos(a)*d,t.z+sin(a)*d,id,h,rand()*2*PI,hue))break;
      }
    }
  }
  const mx=new T.Matrix4(),v=new T.Vector3(),tint=new T.Color();
  return (camera,clock,quality)=>{
    group.visible=quality===3;
    if(!group.visible)return;
    if(!batches)init();
    const eye=camera.position;
    if(last.distanceToSquared(eye)<.69)return;
    last.copy(eye);
    for(const b of batches)b.list.length=0;
    nearbyTrees(locations,eye,151,(t,i,d2)=>{
      t.d2=d2;batches[t.id].list.push(t);
    });
    for(const {list,slots,capacity,meshes} of batches){
      const n=orderedInstances(list,slots,capacity);
      const range=list.length>capacity?Math.sqrt(list[n].d2):151;
      for(let k=0;k<n;k++){
        const t=slots[k];
        const scale=1-.998*T.MathUtils.smoothstep(Math.sqrt(t.d2),range*.81,range);
        mx.copy(t.matrix).scale(v.set(scale,scale,scale));
        for(const obj of meshes)obj.setMatrixAt(k,mx);
        if(meshes[1])meshes[1].setColorAt(k,tint.setRGB(t.hue,1,2-t.hue));
      }
      for(const obj of meshes){
        obj.count=n;obj.visible=n>0;
        if(n){
          if(obj.instanceColor)obj.instanceColor.needsUpdate=true;
          obj.instanceMatrix.needsUpdate=true;obj.computeBoundingSphere();
        }
      }
    }
  };
}
