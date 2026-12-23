import * as T from 'three';

const el=id=>document.getElementById(id);
const span=27,side=2*span+1;
export function pathDisplay(scene,land,nav,life){
  const group=new T.Group();
  group.name='Wildlife routes';scene.add(group);
  // Trace terrain triangles at native 1.25 m spacing. Cells that an animal
  // cannot enter are red, disconnected islands use a muted tint.
  const vertices=side*side*4*6,positions=new T.BufferAttribute(new Float32Array(vertices*3),3);
  const colors=new T.BufferAttribute(new Float32Array(vertices*3),3);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',positions);geo.setAttribute('color',colors);
  const stride=nav.step,sub=stride/2;
  const grid=new T.Mesh(geo,new T.MeshBasicMaterial({transparent:true,opacity:.34,depthWrite:false,side:T.DoubleSide,vertexColors:true}));
  const lines=new T.BufferAttribute(new Float32Array(side*side*16*3),3);
  const edges=new T.BufferGeometry();edges.setAttribute('position',lines);
  const wire=new T.LineSegments(edges,new T.LineBasicMaterial({color:0xd5edd0,opacity:.43,transparent:true,depthWrite:false}));
  const track=new T.BufferAttribute(new Float32Array(24000*3),3);
  const trails=new T.BufferGeometry();trails.setAttribute('position',track);
  const road=new T.Mesh(trails,new T.MeshBasicMaterial({color:0xffcc36,side:T.DoubleSide,toneMapped:false}));
  for(const m of [grid,wire,road]){m.frustumCulled=false;group.add(m);}
  grid.renderOrder=8;wire.renderOrder=9;
  const material=new T.MeshBasicMaterial({color:0xffcf48,toneMapped:false});
  const markers=new T.InstancedMesh(new T.OctahedronGeometry(.31),material,64);
  const mtx=new T.Matrix4();markers.frustumCulled=false;group.add(markers);
  const ground=(x,z)=>Math.max(.03,land.heightAt(x,z));
  let dirty=-1,previousRegion=-1;
  function rebuild(id,component){
    let k=0,j=0;
    for(let r=-span;r<=span;r++)for(let col=-span;col<=span;col++){
      const x=nav.x(id)+col*stride,z=nav.z(id)+r*stride;
      const code=nav.region[nav.cell(x,z)];
      const shade=!code?[.91,.105,.045]:!component||component===code?[.08,.86,.44]:[.16,.38,.48];
      for(const i of [-1,0])for(const l of [-1,0]){
        const X=x+i*sub,Z=z+l*sub;
        for(const v of [0,2,1,1,2,3]){
          const u=X+(v%2)*sub,w=Z+(v>>1)*sub;
          positions.setXYZ(k,u,ground(u,w)+.04,w);colors.setXYZ(k++,...shade);
        }
      }
      for(const f of [-1,0])for(const s of [0,1]){
        const u=x+(f+s)*sub;
        lines.setXYZ(j++,u,ground(u,z-sub)+.061,z-sub);
      }
      for(const f of [-1,0])for(const s of [0,1]){
        const v=z+(f+s)*sub;
        lines.setXYZ(j++,x-sub,ground(x-sub,v)+.061,v);
      }
    }
    edges.setDrawRange(0,j);
    positions.needsUpdate=colors.needsUpdate=lines.needsUpdate=true;
  }
  const box=el('paths');
  const setVisible=on=>{
    group.visible=box.checked=on;
    el('pathKey').hidden=!on;
  };
  setVisible(new URLSearchParams(location.search).has('paths'));
  box.onchange=()=>setVisible(box.checked);
  function update(camera,focus){
    if(!group.visible)return;
    const eye=focus||camera.position;
    const id=nav.cell(eye.x,eye.z);
    if(id<0){grid.visible=wire.visible=road.visible=markers.visible=false;return;}
    grid.visible=wire.visible=road.visible=markers.visible=true;
    const comp=focus?.range.component||nav.region[id];
    if(id!==dirty||comp!==previousRegion){
      rebuild(id,comp);dirty=id;previousRegion=comp;
    }
    let k=0;markers.count=0;
    for(const a of life.animals){
      if(Math.hypot(a.x-eye.x,a.z-eye.z)>67)continue;
      let x=a.x,z=a.z;
      for(let i=a.index;i<a.path.length&&k<track.count-6;i++){
        const p=a.path[i],dx=p.x-x,dz=p.z-z,d=Math.hypot(dx,dz);
        if(d<.01)continue;
        const n=Math.ceil(d/.65),U=.105*dz/d,V=-.105*dx/d;
        for(let j=0;j<n&&k<track.count-6;j++){
          for(const v of [0,1,2,1,2,3]){
            const t=(j+(v>>1))/n,sign=v%2?1:-1;
            const u=x+dx*t+sign*U,w=z+dz*t+sign*V;
            track.setXYZ(k++,u,ground(u,w)+.134,w);
          }
        }
        x=p.x;z=p.z;
      }
      if(a.path.length&&markers.count<64)markers.setMatrixAt(markers.count++,mtx.makeTranslation(x,ground(x,z)+.51,z));
    }
    markers.instanceMatrix.needsUpdate=true;
    track.clearUpdateRanges();if(k)track.addUpdateRange(0,k*3);
    track.needsUpdate=true;trails.setDrawRange(0,k);
  }
  return {update,toggle:()=>setVisible(!box.checked),setVisible};
}
