import * as T from 'three';
import {makeBeast,beastDispose} from './beasts.js';
import {lightField} from './lamps.js';

// One mesh per distinct silhouette. Sample each rig just once at load,
// retaining the antlers, horns and tails that identify a species at range.
const palettes={
  deer:[0xb76739,0x985334,0xab5831,0x874d2e],
  goat:[0xcf955e,0xf0e3c8,0x60382b,0xb07140,0x473935,0xe8d4b3,0x91604a],
  boar:[0x584339,0x644636,0x463830],
  fox:[0xc45521,0xc3682b,0xad451e],rabbit:[0x957251,0x896648,0x796354],
  squirrel:[0xb65828,0xa44221,0xcc6024]
};
const heights={deer:1.18,goat:.79,boar:.82,fox:.416,rabbit:.232,squirrel:.133};
const {sin,cos,atan,max,min,round,abs,PI}=Math;
for(const colors of Object.values(palettes)){
  const base=new T.Color(colors[0]);
  for(let i=0;i<colors.length;i++){
    const c=new T.Color(colors[i]);
    colors[i]=[c.r/base.r,c.g/base.g,c.b/base.b];
  }
}

function silhouette(species,variant){
  const rig=makeBeast(species,0,variant);
  const mesh=rig.root.children[0],source=mesh.geometry;
  const {position,color,skinIndex}=source.attributes,indices=source.index.array;
  const names=mesh.skeleton.bones.map(b=>b.name);
  rig.pose({state:'idle',speed:0,elapsed:1},1.2,1);
  mesh.updateMatrixWorld(true);mesh.skeleton.update();
  const upright=mesh.skeleton.boneMatrices.slice();
  const skullInverse=new T.Matrix4().fromArray(upright,16*names.indexOf('Skull')).invert();
  const earMatrix=new T.Matrix4();
  const eyeSides=new Set();
  rig.pose({state:'graze',speed:0,elapsed:2},1.2,2);
  mesh.updateMatrixWorld(true);mesh.skeleton.update();
  const H=heights[species],pos=[],rgb=[],motion=[],feed=[],tri=[],q=new T.Vector3();

  // The source is a series of separate swept surfaces. Sample intact rings
  // from each large sweep so joints, thin legs and antlers survive reduction.
  // Consecutive rings share an edge. A disjoint index starts a new surface.
  for(let i=0;i<indices.length;){
    const first=indices[i],n=indices[i+2]-indices[i+1];
    if(!(n>=3))throw Error('Expected paired triangle rings for '+species);
    let count=1;
    do{count++;i+=n*6;}while(i<indices.length&&indices[i]===first+(count-1)*n);
    const center=first+Math.floor(count/2)*n;
    const bone=names[skinIndex.getX(center)];
    const x=position.getX(center),z=position.getZ(center);
    const tail=bone.startsWith('Tail'),ear=bone.startsWith('Ear');
    const limb=bone==='Elbow'||bone==='Stifle'||bone==='Wrist'||bone==='Hock';
    const foot=bone==='Foot';
    let sides=4,rows=3,weight=1;
    if(first===0){sides=8;rows=8;}
    else if(bone==='Neck'){sides=6;rows=5;}
    else if(tail){sides=5;rows=6;}
    else if(ear&&n===10){
      sides=4;rows=4;
      earMatrix.fromArray(upright,16*skinIndex.getX(center)).premultiply(skullInverse);
    }
    else if(bone==='Skull'&&n===18){sides=8;rows=7;}
    else if(bone==='Skull'&&n===12){sides=4;rows=3;weight=0;}
    else if(bone==='Skull'&&n===8&&species==='deer'){
      sides=3;rows=count>6?6:3;weight=0;
    }else if(bone==='Skull'&&n===10&&species==='goat'&&count!==8){
      sides=4;rows=7;weight=0;
    }else if(bone==='Skull'&&n===10&&color.getX(center)<.015&&!eyeSides.has(Math.sign(x))){
      sides=4;rows=3;weight=0;eyeSides.add(Math.sign(x));
    }else if(bone==='Beard'&&variant==='male'&&abs(x)<.013){
      sides=3;rows=3;
    }else if(limb){sides=4;rows=6;}
    else if(foot&&n===8&&x*position.getX(first)>0){
      // Coalesce the two cloven toes, omitting the inner one.
      if(['deer','boar','goat'].includes(species)&&abs(position.getX(first))<abs(mesh.skeleton.bones[skinIndex.getX(center)].position.x))continue;
      sides=3;rows=3;weight=0;
    }else continue;
    const offset=pos.length/3;
    for(let j=0;j<rows;j++){
      const row=round(j*(count-1)/(rows-1));
      for(let m=0;m<sides;m++){
        const id=first+row*n+round(m*n/sides);
        q.fromBufferAttribute(position,id);
        if(ear)q.applyMatrix4(earMatrix);
        const {x:u,y:v,z:w}=q;
        const gait=limb||foot?max(0,1-v/(H*.657))*Math.sign(x*z):0;
        const amt=weight*(v<.14*H?.052:1);
        pos.push(u,v,w);
        rgb.push(color.getX(id),color.getY(id),color.getZ(id));
        motion.push(gait*H,tail?max(0,-w*.2):0,amt,first===0?1:0);
        mesh.getVertexPosition(id,q);
        feed.push(q.x-u,q.y-v,q.z-w);
        if(j>0){
          const a=offset+(j-1)*sides+m,b=offset+(j-1)*sides+(m+1)%sides;
          tri.push(a,b,b+sides,a,b+sides,a+sides);
        }
      }
    }
  }
  beastDispose(rig.root);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.setAttribute('gaitWeight',new T.Float32BufferAttribute(motion,4));
  geo.setAttribute('grazingDelta',new T.Float32BufferAttribute(feed,3));
  geo.setIndex(tri);geo.computeVertexNormals();
  return geo;
}

function animate(shader){
  shader.vertexShader=`
    attribute vec4 gaitWeight,herdMotion,herdColor;
    attribute vec3 grazingDelta;
  `+shader.vertexShader.replace('#include <begin_vertex>',`
    vec3 transformed=position+grazingDelta*herdMotion.x;
    transformed.z+=gaitWeight.x*herdMotion.y;
    transformed.y+=max(0.,gaitWeight.x*herdMotion.z);
    transformed.x+=gaitWeight.y*herdMotion.w;
  `).replace('#include <color_vertex>',`
    #include <color_vertex>
    #ifdef USE_COLOR
      vColor.rgb=min(vec3(1.),vColor.rgb*mix(vec3(1.),herdColor.rgb,gaitWeight.z));
      if(herdColor.w>0.&&gaitWeight.w>.5){
        float k=herdColor.w;
        float band=position.z+.055*sin(11.*position.y+k+6.*position.x);
        bool spot=k<1.5?band<-.21:k<2.5?abs(band)<.17:k<3.5?band<.1&&position.y<.64:
          k<4.5?band>.19:abs(band)>.18&&position.y<.61;
        if(spot)vColor.rgb=mix(vColor.rgb,herdColor.b>2.?vec3(.097,.047,.03):vec3(.88,.77,.57),.91);
      }
    #endif
  `);
}

export function distantFauna(scene,land){
  const lit=new T.MeshStandardMaterial({vertexColors:true,roughness:.83,side:T.DoubleSide});
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide});
  lit.onBeforeCompile=depth.onBeforeCompile=animate;
  lightField(lit);
  const byType={},batches=[],dummy=new T.Object3D(),height=land.heightAt;
  const capacity=512;
  function batch(species,variant){
    const geom=silhouette(species,variant);
    const mesh=new T.InstancedMesh(geom,lit,capacity);
    const attr=()=>new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
    const motion=attr(),paint=attr();
    geom.setAttribute('herdMotion',motion);geom.setAttribute('herdColor',paint);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled=false;mesh.count=0;mesh.visible=false;
    mesh.castShadow=mesh.receiveShadow=true;mesh.customDepthMaterial=depth;
    mesh.userData.members=[];
    mesh.name='Distant '+species+' · '+variant;scene.add(mesh);
    const record={mesh,motion,paint};
    batches.push(record);
    return record;
  }
  for(const species of Object.keys(palettes)){
    const base=batch(species,'female');
    byType[species]={female:base,male:species==='goat'||species==='deer'?batch(species,'male'):base,
      young:species==='goat'||species==='boar'?batch(species,'young'):base};
  }
  function begin(){for(const {mesh} of batches){mesh.count=0;mesh.userData.members.length=0;}}
  function add(a,clock){
    const {species,variant,scale,yaw,state,seed,x,y,z}=a;
    const {mesh,motion,paint}=byType[species][variant];
    if(mesh.count>=capacity)return;
    const index=mesh.count++,H=heights[species],l=H*scale*.49;
    mesh.userData.members.push(a);
    const dx=sin(yaw)*l,dz=cos(yaw)*l;
    const forward=(height(x+dx,z+dz)-height(x-dx,z-dz))/(2*l);
    const side=(height(x+dz,z-dx)-height(x-dz,z+dx))/(2*l);
    const speed=min(1,a.speed/(.65*H)),rapid=min(1,a.speed/(4*H));
    const phase=a.phase*2*PI/(H*scale*(1.32+rapid*1.65));
    const step=.26+rapid*.17;
    const amplitude=speed*(.012+.067*rapid);
    const lift=amplitude*(1-cos(phase))*.5-(state==='rest'?.042:0);
    const climb=min(1,(a.climb||0)*5);
    dummy.position.set(x,y+.006+H*scale*lift,z);
    dummy.rotation.set(-atan(forward)*(1-climb)-climb*PI*.5,yaw,atan(side)*.72*(1-climb),'YXZ');
    dummy.scale.setScalar(scale);dummy.updateMatrix();mesh.setMatrixAt(index,dummy.matrix);
    const fed=state==='drink'||state==='graze'||state==='forage';
    const t=clock*2.2+(seed%631);
    const lower=fed?min(1,a.elapsed*6)*(a.food?.kind==='berries'?.61:.975+.022*sin(t*3)):state==='rest'?.49:.023*sin(t);
    motion.setXYZW(index,lower,step*speed*cos(phase),.18*speed*sin(phase),sin(t));
    const available=palettes[species],c=available[abs(seed)%available.length|0];
    if(species==='boar'&&variant==='young')paint.setXYZW(index,1,1,1,0);
    else paint.setXYZW(index,c[0],c[1],c[2],species==='goat'?(seed>>>3)%6:0);
  }
  function finish(){
    for(const {mesh,motion,paint} of batches){
      mesh.visible=mesh.count>0;
      if(!mesh.visible)continue;
      for(const attr of [mesh.instanceMatrix,motion,paint]){
        attr.clearUpdateRanges();attr.addUpdateRange(0,attr.itemSize*mesh.count);attr.needsUpdate=true;
      }
    }
  }
  return {begin,add,finish};
}
