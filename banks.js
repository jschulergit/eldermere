import * as T from 'three';

// Patchy understorey at the woodland edge and willow scrub above the tide line.
export function thickets(land){
  let seed=6309;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  for(let i=0;i<31000;i++){
    const x=(rand()-.5)*(i<22000?2140:820),z=(rand()-.5)*(i<22000?2130:640);
    const y=land.heightAt(x,z);
    if(y<.66||y>106||land.trailAt(x,z)>.08||land.surfaceAt(x,z).tint>.805)continue;
    if((x>-175&&x<-43&&z>3&&z<111)||Math.hypot(x+135,z+105)<51||Math.hypot(x-170,z+23)<24||Math.hypot(x-138,z-16)<10||Math.hypot(x-310,z-145)<14||Math.abs(z-53)<7&&Math.abs(x)<55)continue;
    const slope=Math.hypot(land.heightAt(x+1,z)-y,land.heightAt(x,z+1)-y);
    const nearHill=(x<-69&&x>-216&&z<-1&&z>-75);
    if(slope>1.36||rand()>(nearHill?.35:y<4.3?.32:.025))continue;
    const n=1+Math.floor(rand()*4),size=1.4+rand()*3.1;
    for(let j=0;j<n;j++){
      const X=x+(rand()-.5)*6,Z=z+(rand()-.5)*6,Y=land.heightAt(X,Z);
      if(Y<.5||land.trailAt(X,Z)>.15)continue;
      const h=size*(.63+.62*rand());
      land.trees.push({x:X,y:Y-.37*h,z:Z,h,type:rand()<.042?'gold':'oak',seed:rand()});
    }
  }
}
// A shared wind field bends the tall marginal grass and the ears of grain.
export function fields(scene,land){
  let seed=1348;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const time={value:0};
  const group=new T.Group();group.name='Riparian grass';scene.add(group);
  const batches=[];
  function plant(grain){
    const pos=[],rgb=[],index=[],norm=[];
    const add=(x,y,z,c,nx,nz)=>{
      pos.push(x,y,z);rgb.push(...c);norm.push(nx,.81,nz);
    };
    const count=grain?7:18;
    for(let i=0;i<count;i++){
      const angle=i*2.4+rand(),dx=Math.sin(angle),dz=Math.cos(angle);
      const radial=rand()*(grain?.39:.43),ox=radial*dx,oz=radial*dz;
      const height=(grain?.66+rand()*.18:.59+rand()*.66)-.2*radial;
      const bend=grain?.06:.15+rand()*.31,w=grain?.025:.038;
      const bottom=grain?[.092,.073,.015]:[.025,.05,.023];
      const color=grain?[.54,.341,.076]:[.175,.238,.052];
      const glow=grain?[.83,.56,.154]:[.39,.414,.102];
      const corners=(y,r,spread,c)=>{
        for(const s of [-1,1])add(ox+dx*spread+s*dz*r,y,oz+dz*spread-s*dx*r,c,dx*.46,dz*.46);
      };
      const a=pos.length/3;
      corners(-.18,w,0,bottom);corners(height*.65,w,bend*.24,color);
      corners(height,grain?.014:.002,bend,glow);
      index.push(a,a+1,a+2,a+1,a+3,a+2,a+2,a+3,a+4,a+3,a+5,a+4);
      if(grain){
        corners(height+.085,.033,bend*1.4,glow);
        corners(height+.19,.003,bend*2.,[.93,.714,.265]);
        index.push(a+4,a+5,a+6,a+5,a+7,a+6,a+6,a+7,a+8,a+7,a+9,a+8);
      }
    }
    const geom=new T.BufferGeometry();
    for(const [k,v] of [['position',pos],['color',rgb],['normal',norm]])geom.setAttribute(k,new T.Float32BufferAttribute(v,3));
    geom.setIndex(index);
    const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
    mat.onBeforeCompile=s=>{
      s.uniforms.breeze=time;
      s.vertexShader='uniform float breeze;\n'+s.vertexShader.replace('#include <project_vertex>',`
        vec4 p=instanceMatrix*vec4(transformed,1.);
        float gust=sin(dot(p.xz,vec2(.227,.074))-breeze*1.95);
        float flutter=sin(dot(p.xz,vec2(3.3,2.9))-breeze*3.9);
        float flex=transformed.y*transformed.y;
        p.xz+=vec2(.154,.071)*flex*(gust+.65+.29*flutter);
        p.y-=.041*flex*abs(gust+.75);
        p.y-=smoothstep(128.,196.,length(p.xyz-cameraPosition))*1.4;
        vec4 mvPosition=viewMatrix*p;
        gl_Position=projectionMatrix*mvPosition;
      `);
      s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>','vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;');
    };
    return {geom,mat};
  }
  const reed=plant(false),grain=plant(true),matrix=new T.Matrix4();
  function sector(points,plant){
    if(!points.length)return;
    const mesh=new T.InstancedMesh(plant.geom,plant.mat,points.length);
    points.forEach(([x,y,z,h],i)=>{
      matrix.makeRotationY(rand()*Math.PI*2).scale(new T.Vector3(1,h,1)).setPosition(x,y,z);
      mesh.setMatrixAt(i,matrix);
      mesh.setColorAt(i,new T.Color().setScalar(.71+.36*rand()));
    });
    mesh.receiveShadow=true;mesh.computeBoundingSphere();group.add(mesh);batches.push(mesh);
  }
  for(let j=-6;j<6;j++)for(let i=-6;i<6;i++){
    const points=[];
    for(let k=0;k<730;k++){
      const x=(i+rand())*80,z=(j+rand())*80,y=land.heightAt(x,z);
      if(y<.04||y>.76||Math.abs(z-53)<5||Math.abs(z-89)<3&&x<0)continue;
      if(Math.sin(x*.38-z*.31)+Math.sin(z*.108+x*.077)<.31)continue;
      for(let n=0;n<7;n++){
        const u=x+rand()*3-1.5,v=z+rand()*3-1.5,Y=land.heightAt(u,v);
        if(Y>-.13&&Y<1.1)points.push([u,Y,v,.6+rand()*.53]);
      }
    }
    sector(points,reed);
  }
  for(let i=0;i<4;i++)for(let j=0;j<3;j++){
    let points=[];
    for(let u=0;u<53;u++)for(let v=0;v<49;v++){
      const a=(i*53+u)*.67-70+rand()*.32,b=(j*49+v)*.68-50+rand()*.21;
      const x=213+a*.94-b*.34,z=-53+a*.34+b*.94;
      const {y,grass,tint}=land.surfaceAt(x,z);
      if(tint<.75||grass<.45||Math.hypot(x-170,z+23)<13||Math.hypot(x-138,z-16)<7)continue;
      points.push([x,y,z,.84+.23*rand()]);
    }
    sector(points,grain);
  }
  return {update(camera,t){
    time.value=t;
    for(const m of batches)m.visible=m.boundingSphere.center.distanceTo(camera.position)<m.boundingSphere.radius+199;
  }};
}
