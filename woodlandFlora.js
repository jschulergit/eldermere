import * as T from 'three';
import {stream} from './pasturePlants.js';
import {weavePlants,plantShadows,foliageUniforms} from './foliage.js';

const {cos,sin,PI,sqrt,floor,max,min}=Math,tau=PI*2,golden=2.39996323;
const grids=new WeakMap();

// The canopy and young trees are static once planted. Keep their original
// indices so returning to a stand restores exactly the same plant families.
export function nearbyTrees(sites,eye,radius,visit){
  const span=32,key=(x,z)=>x+z*256;
  let grid=grids.get(sites);
  if(!grid){
    grid=new Map();grids.set(sites,grid);
    for(let i=0;i<sites.length;i++){
      const t=sites[i],id=key(floor(t.x/span),floor(t.z/span));
      if(!grid.has(id))grid.set(id,[]);
      grid.get(id).push(i);
    }
  }
  for(let j=floor((eye.z-radius)/span);j<=floor((eye.z+radius)/span);j++){
    for(let i=floor((eye.x-radius)/span);i<=floor((eye.x+radius)/span);i++){
      const list=grid.get(key(i,j));if(!list)continue;
      for(const k of list){
        const t=sites[k],d2=(t.x-eye.x)**2+(t.y-eye.y)**2+(t.z-eye.z)**2;
        if(d2<radius*radius)visit(t,k,d2);
      }
    }
  }
}

// Retain instance slots through a fly-by. A sort by distance would cause
// a stationary plant to inherit another plant's previous-frame transform.
export function orderedInstances(list,slots,capacity){
  if(list.length>capacity)list.sort((a,b)=>a.d2-b.d2);
  const n=min(capacity,list.length);
  // A returning, previously evicted site must not reclaim an occupied slot.
  for(let i=0;i<n;i++)if(slots[list[i].slot]!==list[i])list[i].slot=undefined;
  slots.length=n;slots.fill(null);
  for(let i=0;i<n;i++){
    const t=list[i];
    if(t.slot<n&&!slots[t.slot])slots[t.slot]=t;
  }
  for(let i=0,k=0;i<n;i++){
    const t=list[i];
    if(slots[t.slot]===t)continue;
    while(slots[k])k++;
    slots[k]=t;t.slot=k++;
  }
  return n;
}

const add=([x,y,z],a,d,h=0)=>[x+cos(a)*d,y+h,z+sin(a)*d];
const rotate=([x,y,z],a,u,v,h)=>[x+cos(a)*u-sin(a)*v,y+h,z+sin(a)*u+cos(a)*v];
const base=[0,-.035,0];

// Leaf maps shared by both renderers. Midrib and branching
// veins have relief, while a neutral border serves bare stems and petals.
function leafMaps(){
  const n=256,h=new Float32Array(n*n),albedo=new Uint8ClampedArray(4*n*n),normals=new Uint8ClampedArray(4*n*n);
  const r=stream(88560),ridge=d=>max(0,1-Math.abs(d));
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const u=(i+.5)/n-.5,x=Math.abs(u),y=j/n,k=i+j*n;
    const branch=13*y-x*(3.47+1.86*y)-2.64*x*x+sin(y*19)*.11+(u<0?.37:0);
    const rib=ridge(x*(41+y*64)),fine=ridge((branch-Math.round(branch))*11)*(1-1.67*x);
    const grain=sin(260*x+12*sin(9*y)+7*y)*.035+.094*(r()-.5);
    const tint=i<7||i>n-8?1:.80+.28*rib+.18*fine+grain+.05*sin(x*21+y*3)+.064*x;
    h[k]=i<8||i>n-9?0:.56*rib+.15*fine+grain*.61;
    albedo.set([255*tint,255*tint,252*tint,255],k*4);
  }
  for(let k=0;k<n*n;k++){
    const x=(h[k-1]??0)-(h[k+1]??0),y=(h[k-n]??0)-(h[k+n]??0);
    const gain=127/sqrt(1+x*x+y*y);
    normals.set([128+x*gain,128+y*gain,128+gain,255],k*4);
  }
  function texture(data,name){
    const t=new T.DataTexture(new Uint8Array(data.buffer),n,n);
    t.name='Woodland leaves · '+name;t.generateMipmaps=true;t.magFilter=T.LinearFilter;
    t.minFilter=T.LinearMipmapLinearFilter;t.anisotropy=4;t.needsUpdate=true;
    return t;
  }
  return {map:texture(albedo,'pigment'),normalMap:texture(normals,'veins')};
}

// These small plants are actual folded leaves, stems and stamens. A shared
// deformation weight at each junction keeps leaf blades attached in gusts.
function specimen(kind){
  const r=stream(85936+91*kind),xyz=[],rgb=[],mask=[],uv=[],ix=[],color=new T.Color();
  function vertex(p,c,shade,w,light=.75,u=0,v=0){
    xyz.push(...p);uv.push(u,v);color.setHex(c).multiplyScalar(shade);
    rgb.push(color.r,color.g,color.b);
    mask.push(w,light,.91*light);
    return xyz.length/3-1;
  }
  function quad(a,b,c,d){ix.push(a,b,c,c,b,d);}
  function stem(p,q,rad,c,w,v,tip=rad*.87){
    const a=Math.atan2(q[2]-p[2],q[0]-p[0]);
    const angle=Math.atan2(q[1]-p[1],Math.hypot(q[0]-p[0],q[2]-p[2]));
    const start=xyz.length/3;
    for(let j=0;j<4;j++){
      const u=sin(j*PI/2),b=cos(j*PI/2);
      const ring=(o,R)=>rotate(o,a,-R*u*sin(angle),R*b,R*u*cos(angle));
      vertex(ring(p,rad),c,.70,w,.12);vertex(ring(q,tip),c,.99,v,.12);
    }
    for(let j=0;j<4;j++){
      const k=start+j*2,m=start+((j+1)%4)*2;
      quad(k,m,k+1,m+1);
    }
  }
  // A cupped blade with a tapering tip, a raised midrib and a paler edge.
  function blade(p,a,l,b,h,bow,c,w,v,shade=1,segments=3){
    let prev;
    for(let i=0;i<=segments;i++){
      const u=i/segments,width=b*(i===0?.025:i===segments?.02:sin(PI*u)**.65);
      const y=h*u+bow*sin(PI*u),k=xyz.length/3;
      for(const side of [-1,0,1]){
        const pt=rotate(p,a,l*u,side*width,y-(side?width*.27:0));
        vertex(pt,c,shade*(.61+.54*u)*(side?.97:1.17),w+(v-w)*u,.74,.5+.45*side,.01+.98*u);
      }
      if(i)for(let j=0;j<2;j++)quad(prev+j,prev+j+1,k+j,k+j+1);
      prev=k;
    }
  }
  function berry(p,b,h,c,w){
    for(let j=0;j<=5;j++){
      const k=xyz.length/3,t=j*PI/5;
      for(let i=0;i<8;i++)vertex(add(p,i*tau/8,b*max(.01,sin(t)),h*cos(t)),c,.88+.43*cos(t),w,.16);
      if(j)for(let i=0;i<8;i++)quad(k-8+i,k-8+(i+1)%8,k+i,k+(i+1)%8);
    }
  }
  if(kind===0){
    // Buckler fern. Pairs of progressively smaller pinnae follow the
    // rising and falling curve of the rachis. Inner fronds are still curled.
    for(let j=0;j<9;j++){
      const a=j*golden+.5*r(),reach=.86-j*.067+r()*.11,H=.17+.056*j+.15*r();
      const ridge=t=>add(base,a,reach*t**1.52,H*t+reach*.48*sin(t*PI));
      const sway=t=>(.04+.055*H)*t*t;
      const green=j<2?0x63712f:j<5?0x588234:0x86a843;
      for(let i=1;i<=13;i++){
        const t=i/13,p=ridge(t),w=sway(t),l=.184*(1.12-t**2);
        stem(ridge(t-1/13),p,.0055-.004*t,0x7a8940,sway(t-1/13),w);
        if(i<3)continue;
        for(const sign of [-1,1]){
          const b=a+sign*(1.35-.79*t+.09*r());
          const extent=l*(.77+.29*r());
          const mid=add(p,b,extent*.46,extent*.18),v=w+extent*.04;
          const root=vertex(p,green,.56,w,.74,.5,.01),tip=vertex(add(p,b,extent,extent*(.27-.56*t)),green,1.15,v,.74,.5,.98);
          const vein=vertex(mid,green,1.13,(w+v)/2,.74,.5,.45);
          for(const side of [-1,1]){
            let prev=root;
            for(let k=1;k<=6;k++){
              const f=k/6,width=sin(PI*f)**.64*(k%2?.20:.14);
              const pt=rotate(p,b,extent*f,side*extent*width,extent*(f*(.27-.56*t)+.044*sin(f*PI)));
              const lip=k===6?tip:vertex(pt,green,.74+f*.39,w+(v-w)*f,.76,.5+side*.45,f);
              if(side>0)ix.push(prev,vein,lip);else ix.push(prev,lip,vein);
              prev=lip;
            }
          }
        }
      }
    }
    const end=add(base,1.7,.13,.67);
    stem(base,end,.0046,0x9ca34f,0,.047);
    let p=end;
    for(let i=1;i<=23;i++){
      const t=i/23,b=t*8.65,rad=.038-.027*t;
      const q=add(end,1.7,.038-rad*cos(b),rad*sin(b));
      stem(p,q,.005,0xa6b84e,.047,.047);p=q;
    }
  }else if(kind===1){
    // Bilberry. Arching woody stems, small alternating leaves, blue fruit.
    for(let j=0;j<8;j++){
      const a=j*golden,h=.38+.25*r(),d=.19+.18*r();
      let p=base;
      for(let i=1;i<=6;i++){
        const t=i/6,q=add(base,a,d*t,h*t+.12*sin(PI*t)),w=.035*t;
        const b=a+(i%2?-1:1)*1.18;
        stem(p,q,.009-.005*t,0x76732f,w-.035/6,w);
        if(i>=2){
          for(const side of [-1,1])blade(q,b+.63*side,.074+.041*r(),.032,.037,.018,
            i<4?0x416a35:0x779b40,w,w+.006,1,4);
          if(i<6&&r()<.41){
            const fruit=add(q,b,.029,-.029);
            stem(q,fruit,.002,0x816432,w,w);
            berry(fruit,.015,.015,0x535679,w);
          }
        }
        p=q;
      }
    }
  }else if(kind===2){
    // Ramsons. Broad, arching leaves and airy white star-shaped umbels.
    for(let j=0;j<10;j++){
      const a=j*golden;
      blade(base,a,.21+r()*.14,.06,.12+.19*r(),.135,j%2?0x578229:0x659d43,0,.047,1,5);
    }
    for(let j=0;j<3;j++){
      const q=add(base,j*golden,.12+.06*r(),.41+.19*r()),w=.052;
      stem(base,q,.005,0x7f9f45,0,w);
      for(let i=0;i<12;i++){
        const t=i/12,p=add(q,i*golden,.08*sqrt(t),.073*sqrt(1-t));
        stem(q,p,.0016,0x98a753,w,w,.001);
        for(let k=0;k<6;k++){
          const a=k*tau/6+j;
          const root=vertex(p,0xe6cf70,.91,w);
          const mid=add(p,a,.012,.008);
          const b=vertex(add(mid,a+PI*.5,.005),0xfffcef,1.03,w);
          const c=vertex(add(mid,a-PI*.5,.005),0xfffefa,.88,w);
          quad(root,b,c,vertex(add(p,a,.022,.009+.006*cos(a-i*golden)),0xffffff,1.12,w));
        }
      }
    }
  }else{
    // Rosebay willowherb marks bright breaks along the woodland margin.
    const a=.8,H=1.28;
    const apex=t=>add(base,a,.17*t*t,H*t);
    const flex=t=>.142*t*t;
    for(let j=1;j<=28;j++){
      const t=j/28,q=apex(t),b=j*golden,w=flex(t);
      stem(apex(t-1/28),q,.008-.005*t,0x9d5b41,flex(t-1/28),w);
      if(t<.58){
        blade(q,b,.245-.12*t,.018,.014+.14*t,.054,0x568344,w,w+.023,1,4);
        continue;
      }
      const o=add(q,b,.064*(1.9-t),.027);
      stem(q,o,.0026,0xa75153,w,w);
      if(t>.92){berry(o,.01,.022,0xb83369,w);continue;}
      const s=.92+.15*r()-.27*t;
      for(let i=0;i<4;i++){
        const c=i*PI*.5+.74,y=sin(c),z=cos(c);
        const center=vertex(rotate(o,b,.012,.028*s*z,.028*s*y),0xe34391,.99,w);
        let prev;
        for(let j=0;j<=10;j++){
          const t=j*tau/10,L=.025*(1-cos(t)),W=.015*sin(t)*(1-.39*cos(t));
          const v=vertex(rotate(o,b,.008*(1-cos(t))+.003*sin(3*t),s*(L*z+W*y),s*(L*y-W*z)),
            L<.014?0xffcae0:0xfc87b9,1,w);
          if(j)ix.push(center,prev,v);
          prev=v;
        }
      }
      stem(o,add(o,b,.031,.005),.0023,0xffead8,w,w);
    }
  }
  const g=new T.BufferGeometry();
  for(const [name,values] of [['position',xyz],['color',rgb],['plantFlex',mask]])
    g.setAttribute(name,new T.Float32BufferAttribute(values,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(ix);g.computeVertexNormals();g.computeBoundingSphere();
  g.boundingSphere.radius+=.17;
  return g;
}

export function woodlandFlora(parent,land,woodland,ecology){
  const group=new T.Group();group.name='Woodland colonies';group.visible=false;parent.add(group);
  const nav=woodland.nav,site={},cache=new Map(),last=new T.Vector3(1e5,1e5,1e5);
  const mat=new T.Matrix4(),color=new T.Color(),size=new T.Vector3();
  const focus=foliageUniforms.animalEye.value,previous=new T.Vector4();
  let families,level=0;
  function grow(){
    const grass=weavePlants(new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,
      ...leafMaps(),normalScale:new T.Vector2(1.16,1.16),roughness:.77}));
    return ['Buckler ferns','Bilberry bushes','Wild garlic','Rosebay willowherb'].map((name,kind)=>{
      const capacity=[178,182,284,240][kind],g=specimen(kind);
      const mesh=new T.InstancedMesh(g,grass,capacity);
      mesh.name=name;mesh.count=0;mesh.castShadow=mesh.receiveShadow=true;
      mesh.customDepthMaterial=plantShadows(grass);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      group.add(mesh);
      return {mesh,capacity,reach:[41,47,45,72][kind],list:[],slots:[]};
    });
  }
  // Perennial colonies follow a host stand rather than the camera. A
  // clearing gets drifts of flowers, dense canopy a green ground layer.
  function populate(t){
    const r=stream((t.seed*4294967296)^Math.imul(floor(t.x*32),5639)^Math.imul(floor(t.z*32),27011));
    const plants=[];
    if(t.h<5.1||t.y<.85||t.y>150||land.trailAt(t.x,t.z)>.08)return plants;
    if((t.x+196)**2+(t.z-805)**2<44**2)return plants;
    const number=1+floor(r()*3),start=tau*r();
    for(let i=0;i<number;i++){
      const a=start+golden*i+r()*.52,d=.94+r()*min(5.8,t.h*.38);
      const x=t.x+d*cos(a),z=t.z+d*sin(a);
      const {sun,moisture,slope,altitude,water}=ecology.sample(x,z,site);
      if(slope>.58||r()>.59+.55*moisture+.15*(1-sun)-.33*slope)continue;
      const wet=moisture+.19*water-.14*altitude;
      const kind=sun>.41&&r()<sun*.69?3:wet>.50&&r()<.49?2:
        r()<.52+(t.type==='pine'?.08:-.13)+.41*altitude-.51*wet?1:0;
      const count=kind===2||kind===3?5+floor(7*r()):2+floor(4*r());
      const yaw=r()*tau,spread=kind===0?.77:kind===1?.61:.36;
      const height=.77+.34*r()+.23*(moisture-.35)-.15*altitude;
      const hue=.83+.31*r();
      for(let j=0;j<count;j++){
        const b=j*golden+yaw,dist=sqrt(j)*spread*(.77+.5*r());
        const X=Math.fround(x+cos(b)*dist),Z=Math.fround(z+sin(b)*dist),Y=land.heightAt(X,Z);
        // Test individual roots. The road mask also reserves bridge
        // approaches and nav.open checks stone, wood and built footprints.
        if(Y<.72||land.pondLevelAt(X,Z)||land.trailAt(X,Z)>.05||!nav.open(X,Z,.21))continue;
        const h=height*(.63+.56*r())*(1-.21*j/count);
        plants.push({kind,x:X,y:level===3||land.nativeTerrain?land.fineHeight(X,Z):Y,z:Z,yaw:r()*tau,h,w:h*(.85+.35*r()),
          hue,shade:.8+.42*r()});
      }
    }
    return plants;
  }
  return (eye,quality)=>{
    group.visible=quality>0;
    if(!quality)return;
    if(quality===level&&focus.w===previous.w&&last.distanceToSquared(eye)<(focus.w?.0016:.16)&&
      (!focus.w||(focus.x-previous.x)**2+(focus.z-previous.z)**2<.0016))return;
    if(quality!==level){cache.clear();level=quality;}
    last.copy(eye);previous.copy(focus);
    families??=grow();
    const factor=[0,.39,.67,1][level];
    const dx=focus.x-eye.x,dz=focus.z-eye.z,length2=max(.001,dx*dx+dz*dz);
    for(const b of families)b.list.length=0;
    // Hysteresis keeps the same rooted plants as the viewer walks across a
    // cell boundary. Only templates and local transforms can be resident.
    for(const t of cache.keys())if((t.x-eye.x)**2+(t.y-eye.y)**2+(t.z-eye.z)**2>108**2)cache.delete(t);
    nearbyTrees(land.trees,eye,12+72*factor,t=>{
      if(!cache.has(t))cache.set(t,populate(t));
      for(const p of cache.get(t)){
        const b=families[p.kind];
        p.d2=(p.x-eye.x)**2+(p.y-eye.y)**2+(p.z-eye.z)**2;
        if(p.d2<(b.reach*factor)**2)b.list.push(p);
      }
    });
    for(const {mesh,list,slots,capacity,reach} of families){
      const limit=Math.ceil(capacity*factor*factor),n=orderedInstances(list,slots,limit);
      mesh.count=n;mesh.visible=n>0;
      mesh.castShadow=quality>1;
      if(!n)continue;
      const range=list.length>limit?sqrt(list[n].d2):reach*factor;
      for(let i=0;i<n;i++){
        const p=slots[i];
        const scale=1-.999*T.MathUtils.smoothstep(sqrt(p.d2),range*.69,range);
        // The low camera follows rabbits and squirrels at blade height.
        // Yield only the soft stems crossing that narrow line of sight.
        let height=p.h;
        if(focus.w&&p.d2<length2+12){
          const u=p.x-eye.x,v=p.z-eye.z,t=max(0,min(1,(u*dx+v*dz)/length2));
          const offset=Math.hypot(u-t*dx,v-t*dz);
          height*=1-.95*focus.w*(1-T.MathUtils.smoothstep(offset,.24,.81));
        }
        mat.makeRotationY(p.yaw).scale(size.set(p.w*scale,height*scale,p.w*scale));
        mesh.setMatrixAt(i,mat.setPosition(p.x,p.y-.012,p.z));
        mesh.setColorAt(i,color.setRGB(p.shade*p.hue,p.shade,p.shade*(1.91-p.hue)));
      }
      mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
      mesh.computeBoundingSphere();
    }
  };
}
