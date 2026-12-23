import * as T from 'three';
import {grainPlots} from './grain.js';
import {windGLSL,lightGLSL,foliageUniforms} from './foliage.js';

// Patchy understorey at the woodland edge and willow scrub above the tide line.
export function thickets(land,ecology){
  let seed=6309;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  for(let i=0;i<31000;i++){
    const x=(rand()-.5)*(i<22000?2140:820),z=(rand()-.5)*(i<22000?2130:640);
    const y=land.heightAt(x,z);
    if(y<.66||y>106||land.trailAt(x,z)>.08||land.surfaceAt(x,z).tint>.805)continue;
    if((x>-175&&x<-43&&z>3&&z<111)||Math.hypot(x+135,z+105)<51||Math.hypot(x-170,z+23)<24||Math.hypot(x-138,z-16)<10||Math.hypot(x-310,z-145)<14||Math.abs(z-53)<7&&Math.abs(x)<55)continue;
    const slope=Math.hypot(land.heightAt(x+1,z)-y,land.heightAt(x,z+1)-y);
    const nearHill=(x<-69&&x>-216&&z<-1&&z>-75);
    if(slope>1.36)continue;
    const site=ecology.sample(x,z);
    const bank=site.water*site.moisture;
    const habitat=(.45+.63*site.moisture+.35*site.sun)*(1-.49*site.slope)*(1-.52*site.altitude);
    if(rand()>(nearHill?.35:.024+.34*bank)*habitat)continue;
    const n=1+Math.floor(rand()*4),size=(1.4+rand()*3.1)*(.8+.34*site.moisture);
    for(let j=0;j<n;j++){
      const X=x+(rand()-.5)*6,Z=z+(rand()-.5)*6,Y=land.heightAt(X,Z);
      if(Y<.5||land.trailAt(X,Z)>.15)continue;
      const h=size*(.63+.62*rand());
      land.trees.push({x:X,y:Y-.37*h,z:Z,h,type:rand()<.042?'gold':'oak',seed:rand()});
    }
  }
}
// A shared wind field bends the tall marginal grass and the ears of grain.
export function fields(scene,land,ecology){
  let seed=1348;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const group=new T.Group();group.name='Riparian grass';scene.add(group);
  const batches=[];
  function riverReeds(){
    const pos=[],rgb=[],index=[],norm=[],stems=[],fine=[];
    const add=(x,y,z,c,nx,nz)=>{
      pos.push(x,y,z);rgb.push(...c);norm.push(nx,.81,nz);
    };
    const count=18;
    for(let i=0;i<count;i++){
      const angle=i*2.4+rand(),dx=Math.sin(angle),dz=Math.cos(angle);
      const radial=rand()*.43,ox=radial*dx,oz=radial*dz;
      const height=.59+rand()*.66-.2*radial;
      const bend=.15+rand()*.31,w=.038;
      const bottom=[.025,.05,.023];
      const color=[.175,.238,.052];
      const glow=[.39,.414,.102];
      const corners=(y,r,spread,c)=>{
        for(const s of [-1,1])add(ox+dx*spread+s*dz*r,y,oz+dz*spread-s*dx*r,c,dx*.46,dz*.46);
      };
      const a=pos.length/3;
      corners(-.18,w,0,bottom);corners(height*.65,w,bend*.24,color);
      corners(height,.002,bend,glow);
      for(let j=0;j<6;j++)stems.push(ox,0,oz);
      const faces=i%2?fine:index;
      faces.push(a,a+1,a+2,a+1,a+3,a+2,a+2,a+3,a+4,a+3,a+5,a+4);
    }
    const geom=new T.BufferGeometry();
    for(const [k,v] of [['position',pos],['color',rgb],['normal',norm]])geom.setAttribute(k,new T.Float32BufferAttribute(v,3));
    geom.setIndex(index);
    const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
    mat.onBeforeCompile=s=>{
      Object.assign(s.uniforms,foliageUniforms);
      const varyings='varying vec3 vFieldRest; varying float vFieldTip;\n';
      s.vertexShader=windGLSL+varyings+`
        #ifdef EXTRA_BLADES
          attribute vec3 bladeRoot;
        #endif
      `+s.vertexShader.replace('#include <defaultnormal_vertex>',`
        #include <defaultnormal_vertex>
        vec3 root=instanceMatrix[3].xyz;
        float d=distance(root,elderEye)/elderReach;
        vec2 wind=elderWind(root);
        vFieldTip=smoothstep(.0,.84,position.y);
        transformedNormal-=mat3(viewMatrix)*vec3(wind.x,0.,wind.y)*(.48*vFieldTip);
      `).replace('#include <begin_vertex>',`
        #include <begin_vertex>
        #ifdef EXTRA_BLADES
          transformed=mix(position,bladeRoot,smoothstep(22.,49.,d));
        #endif
        vFieldRest=(instanceMatrix*vec4(position,1.)).xyz;
        float flex=pow(clamp(transformed.y,0.,1.32),1.82);
        vec2 sway=wind*(.27*flex);
        transformed.xz+=vec2(dot(sway,instanceMatrix[0].xz),dot(sway,instanceMatrix[2].xz));
        transformed.y-=.053*flex*dot(wind,wind);
        transformed*=1.-smoothstep(122.,196.,d);
      `);
      s.fragmentShader=lightGLSL+varyings+s.fragmentShader
        .replace('#include <normal_fragment_begin>','vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
        .replace('#include <opaque_fragment>',`
          outgoingLight=elderLeafLight(outgoingLight,diffuseColor.rgb,normal*mat3(viewMatrix),vFieldRest,.34+.43*vFieldTip,vFieldTip*.78);
          #include <opaque_fragment>
        `);
    };
    return {geom,mat,fine,stems};
  }
  const reed=riverReeds(),matrix=new T.Matrix4();
  const detail=reed.mat.clone();
  detail.defines={EXTRA_BLADES:1};
  detail.onBeforeCompile=reed.mat.onBeforeCompile;
  seed=4012297615; // Preserve the original riverbank layout independently of grain models.
  function sector(points,plant){
    if(!points.length)return;
    const mesh=new T.InstancedMesh(plant.geom,plant.mat,points.length);
    mesh.name=plant.name||'Marginal reeds';
    points.forEach(([x,y,z,h,yaw=rand()*Math.PI*2,tint=.71+.36*rand()],i)=>{
      matrix.makeRotationY(yaw).scale(new T.Vector3(1,h,1)).setPosition(x,y,z);
      mesh.setMatrixAt(i,matrix);
      mesh.setColorAt(i,new T.Color().setScalar(tint));
    });
    mesh.receiveShadow=true;mesh.computeBoundingSphere();mesh.boundingSphere.radius+=.75;
    group.add(mesh);batches.push([mesh,196]);
    // The denser blades and husks share all instance and vertex data with
    // their parent field. Their tips retreat to the stalk before culling.
    if(!plant.fine.length)return;
    if(!plant.extra){
      const geo=plant.extra=new T.BufferGeometry();
      for(const [key,attr] of Object.entries(plant.geom.attributes))geo.setAttribute(key,attr);
      geo.setAttribute('bladeRoot',new T.Float32BufferAttribute(plant.stems,3));
      geo.setIndex(plant.fine);
    }
    const tips=new T.InstancedMesh(plant.extra,detail,0);
    tips.name=mesh.name+' · fine growth';
    tips.count=mesh.count;tips.instanceMatrix=mesh.instanceMatrix;tips.instanceColor=mesh.instanceColor;
    tips.boundingSphere=mesh.boundingSphere;tips.receiveShadow=true;
    group.add(tips);batches.push([tips,49]);
  }
  for(let j=-6;j<6;j++)for(let i=-6;i<6;i++){
    const points=[];
    for(let k=0;k<730;k++){
      const x=(i+rand())*80,z=(j+rand())*80,y=land.heightAt(x,z);
      if(y<.04||y>.76||Math.abs(z-53)<5||Math.abs(z-89)<3&&x<0)continue;
      const {water,moisture,sun,slope}=ecology.sample(x,z);
      const suitability=.38*water+.42*moisture+.2*sun-.29*slope;
      if(Math.sin(x*.38-z*.31)+Math.sin(z*.108+x*.077)<1.23-1.2*suitability)continue;
      for(let n=0;n<7;n++){
        const u=x+rand()*3-1.5,v=z+rand()*3-1.5,Y=land.heightAt(u,v);
        if(Y>-.13&&Y<1.1)points.push([u,Y,v,.6+rand()*.53]);
      }
    }
    sector(points,reed);
  }
  grainPlots(land,sector,reed.mat);
  return {update(camera,reach){
    for(const [m,range] of batches){
      const {center,radius}=m.boundingSphere;
      m.visible=center.distanceToSquared(camera.position)<(radius+range*reach)**2;
    }
  }};
}
