import * as T from 'three';

// Small deposits in the lee of slopes and around exposed soil. Build these
// on the final relief rather than the coarse elevation used by large cliffs.
const {sin,cos,abs,min,max,floor,hypot,PI}=Math;
const noise=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const tau=2*PI,key=(x,z)=>1024*z+x;
const pick=(rng,colors)=>colors[floor(rng()*colors.length)];

function feederRoots(tree,land){
  const random=noise((tree.x*72837+tree.z*13511)|0);
  const pos=[],uv=[],col=[],indices=[];
  const at=land.fineHeight;
  // Horizontal tangent, cross-section normal, and a flared, ribbed base.
  // A short section is exposed after each change in the erosion profile.
  function tendril(x,z,angle,r0,length,fork){
    const sections=fork?16:10,steps=fork?9:6;
    const phase=random()*tau,bend=.65*(random()-.5),rise=.035+.02*random();
    let y=at(x,z),start=-1,previous=-1;
    const u0=random(),v0=random();
    for(let i=0;i<=sections;i++){
      const t=i/sections,a=angle+bend*t+.37*sin(t*5+phase)+.14*sin(13*t+phase);
      const dx=cos(a),dz=sin(a);
      if(i){
        x+=length*dx/sections;z+=length*dz/sections;
        y=at(x,z);
      }
      if(y<.24+land.pondLevelAt(x,z)||land.trailAt(x,z)>.21)break;
      const width=r0*(1-.96*t)**1.36*(.95+.13*sin(16*t+phase));
      const base=y-.21*width+.65*width*cos(8*t+phase)-rise*t*t;
      if(fork&&i===8)tendril(x,z,a+(random()<.5?-1:1)*.64,width*.79,length*.48,false);
      if(i===sections&&width<.005)break;
      start=pos.length/3;
      for(let j=0;j<=steps;j++){
        const u=j/steps,b=u*tau,height=sin(b);
        const r=width*(.96+.077*sin(3*b+t*6)+.062*sin(5*b+t*2));
        const across=cos(b)*r;
        const px=x+dz*across,pz=z-dx*across;
        const h=base+(height<0?1.18:.84)*height*r;
        pos.push(px,h,pz);
        const light=.54+.33*height+.086*sin(t*6+7*b)+.12*random();
        const moss=height>.21&&sin(t*11+phase+2*b)>.62;
        col.push(light*(moss?.68:.92),light*(moss?1.28:.92),light*(moss?.43:.84));
        uv.push(u0+u*tau*r0*.89,v0+length*t*.72);
        if(previous>=0&&j){
          const a=previous+j-1,c=start+j-1;
          indices.push(a,c,a+1,c,c+1,a+1);
        }
      }
      previous=start;
    }
  }
  const r=min(.21,.012*tree.h),n=4+floor(random()*4);
  for(let i=0;i<n;i++){
    const a=i*2.39996+random()*.5;
    tendril(tree.x+.37*r*cos(a),tree.z+.37*r*sin(a),a,r*(.66+.44*random()),
      (.85+.85*random())*min(2.5,.16*tree.h),true);
  }
  if(!indices.length)return null;
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(col,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}
function stoneGeometry(){
  const g=new T.IcosahedronGeometry(1,1),p=g.attributes.position;
  const colors=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const v=1+.14*sin(5*x+3*z)*sin(3*y+1)+.094*cos(7*z-3*x);
    p.setXYZ(i,v*x+.18*y,v*y*(1-.2*abs(y)),v*z);
    const light=.64+.24*y+.14*cos(3*z+x);
    colors.push(light,light,light);
    g.attributes.uv.setXY(i,.27*x+.1*y,.22*z+.05*y);
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  return g;
}

export function erodedBanks(scene,land,maps,bark){
  const group=new T.Group();
  group.name='Eroded banks and forest margins';scene.add(group);
  const barkMat=new T.MeshStandardMaterial({
    map:bark?.map||maps[2],normalMap:bark?.normalMap||maps[3],
    normalScale:new T.Vector2(.92,.86),roughness:.92,vertexColors:true,side:T.DoubleSide
  });
  const flint=new T.MeshStandardMaterial({
    map:maps[4],normalMap:maps[5],normalScale:new T.Vector2(.68,.62),
    roughness:.82,vertexColors:true
  });
  const cap=6000,stones=new T.InstancedMesh(stoneGeometry(),flint,cap);
  stones.name='Embedded flint and gravel';stones.castShadow=stones.receiveShadow=true;
  stones.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const matrix=new T.Matrix4(),rot=new T.Quaternion(),euler=new T.Euler(),scale=new T.Vector3(),pos=new T.Vector3(),color=new T.Color();
  group.add(stones);
  const trees=new Map(),roots=new Map();
  for(const t of land.trees){
    if(t.h<7||t.y<.5)continue;
    const k=key(floor(t.x/10),floor(t.z/10));
    if(!trees.has(k))trees.set(k,[]);
    trees.get(k).push(t);
  }
  let stoneCount=0;
  const cell=(i,j,p)=>{
    const rng=noise(Math.imul(i+487,572037)^(Math.imul(j-935,957553)));
    const bank=[0x82715c,0x938875,0x7d745f,0x544a44],chips=[0x796858,0x706653,0x998571,0xa49c7d,0x5a5842];
    for(let k=0;k<62;k++){
      const x=(i+rng())*10,z=(j+rng())*10;
      const base=(floor(x*.8+1024.5)+2049*floor(z*.8+1024.5));
      if(base<0||base>=land.h.length||land.h[base]<8195)continue;
      const mask=land.pondMask[base]/255;
      const shore=mask>.18||land.h[base]<8365;
      const path=land.trailAt(x,z);
      const sparse=1-land.cover.image.data[base*4]/255;
      if(rng()>.047+.78*mask+.45*sparse+.16*path)continue;
      const size=(shore?.023:.013)+rng()**4*(shore?.151:path>.4?.041:.081);
      const amount=2+floor(rng()*8),tint=pick(rng,shore?bank:chips);
      for(let k=0;k<amount;k++){
        const a=k*2.399+.43*rng(),d=k?(size*1.25+.32*rng()):0;
        const X=x+d*cos(a),Z=z+d*sin(a),width=size*(k?.21+.39*rng():1);
        const pitch=(rng()-.5)*.61,roll=(rng()-.5)*.39,aspect=.44+.53*rng(),high=.35+.49*rng();
        const intensity=.52+.75*rng();
        const dd=(p.x-X)**2+(p.z-Z)**2;
        if(dd>21**2||stoneCount>=cap)continue;
        const Y=land.fineHeight(X,Z);
        if(Y<land.pondLevelAt(X,Z)-width*.36||Y<.014||abs(p.y-Y)>23)continue;
        const fade=min(1,(21-Math.sqrt(dd))*.21);
        const w=width*fade;
        pos.set(X,Y-w*.15,Z);
        rot.setFromEuler(euler.set(pitch,a,roll,'YXZ'));
        scale.set(w,w*high,w*aspect);
        stones.setMatrixAt(stoneCount,matrix.compose(pos,rot,scale));
        stones.setColorAt(stoneCount++,color.setHex(tint).multiplyScalar(intensity));
      }
    }
  };
  const prev=new T.Vector3(1e6,1e6,1e6);
  return (camera,active)=>{
    const p=camera.position;
    group.visible=active&&p.y<land.heightAt(p.x,p.z)+44;
    if(!group.visible){prev.setScalar(1e6);return;}
    for(const [t,mesh] of roots)if((t.x-p.x)**2+(t.z-p.z)**2>36*36){
      if(mesh){group.remove(mesh);mesh.geometry.dispose();}
      roots.delete(t);
    }
    const ix=floor(p.x/10),iz=floor(p.z/10);
    const move=prev.distanceToSquared(p)>2;
    if(move){prev.copy(p);stoneCount=0;}
    let budget=6;
    for(let j=iz-3;j<=iz+3;j++)for(let i=ix-3;i<=ix+3;i++){
      if(move)cell(i,j,p);
      if(budget===0)continue;
      const list=trees.get(key(i,j));if(!list)continue;
      for(const t of list){
        if(!budget||roots.has(t)||(t.x-p.x)**2+(t.z-p.z)**2>24*24)continue;
        const g=feederRoots(t,land),mesh=g?new T.Mesh(g,barkMat):null;
        if(mesh){
          mesh.name='Exposed roots';mesh.receiveShadow=mesh.castShadow=true;
          group.add(mesh);
        }
        roots.set(t,mesh);budget--;
      }
    }
    if(move){
      stones.count=stoneCount;stones.visible=stoneCount>0;
      if(stoneCount){
        for(const a of [stones.instanceMatrix,stones.instanceColor]){
          a.clearUpdateRanges();a.addUpdateRange(0,a.itemSize*stoneCount);a.needsUpdate=true;
        }
        stones.computeBoundingSphere();
      }
    }
  };
}
