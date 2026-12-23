import * as T from 'three';
import {weavePlants,plantShadows} from './foliage.js';
import {lightField} from './lamps.js';

const {sin,cos,PI}=Math, tau=2*PI, turn=2.39996323;
const shift=([x,y,z],a,d,h=0)=>[x+d*cos(a),y+h,z+d*sin(a)];
const pick=(r,options)=>options[Math.floor(r()*options.length)];
function random(seed){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
}

// The extra pair stores signed distance from the leaf's centre vein and
// fractional length along the blade. Non-leaf vertices use a negative length.
function builder(coarse=false){
  const coords=[],colors=[],flex=[],veins=[],faces=[],color=new T.Color();
  function vertex(p,c,value=1,w=0,u=0,v=-1){
    coords.push(...p);
    color.setHex(c).multiplyScalar(value);
    colors.push(color.r,color.g,color.b);
    flex.push(w,v<0?0:.78,v<0?0:.89);
    veins.push(u,v);
    return coords.length/3-1;
  }
  function strip(a,b,c,d){faces.push(a,b,c,c,b,d);}
  // Axial profiles for canes, berries, acorns and pebbles.
  function lathe(a,b,n,rings,wind=0){
    const d=new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a));
    const axis=d.clone().normalize();
    const u=axis.clone().cross(Math.abs(axis.y)>.95?new T.Vector3(0,0,1):new T.Vector3(0,1,0)).normalize();
    const v=axis.clone().cross(u);
    let prev;
    for(const [t,r,c,f=1,bend=wind] of rings){
      const start=coords.length/3;
      for(let j=0;j<n;j++){
        const angle=j*tau/n,x=r*cos(angle),y=r*sin(angle);
        vertex([a[0]+d.x*t+u.x*x+v.x*y,a[1]+d.y*t+u.y*x+v.y*y,a[2]+d.z*t+u.z*x+v.z*y],c,f,bend);
        const k=(j+1)%n;
        if(prev!==undefined)strip(prev+j,prev+k,start+j,start+k);
      }
      prev=start;
    }
  }
  function leaf(p,angle,l,w,h,c,bend=0,fallen=false){
    let prev;
    const m=fallen?5:coarse?3:10;
    for(let j=0;j<=m;j++){
      const t=j/m,shape=sin(PI*t)**.74;
      const centre=shift(p,angle,t*l,t*h+shape*w*.45);
      const r=shape*w*(fallen?.82+.18*cos(t*6*PI):j%2?.91:1);
      const start=coords.length/3;
      for(const side of [-1,0,1]){
        const q=shift(centre,angle+PI/2,side*r,-Math.abs(side)*r*.39);
        vertex(q,c,(.72+.42*t)*(side?.85:1.1),bend+(fallen?0:t*.015),side,t);
        if(j&&side<1){
          const a=prev+side+1,b=start+side+1;
          strip(a,b,a+1,b+1);
        }
      }
      prev=start;
    }
  }
  function geometry(){
    const geo=new T.BufferGeometry();
    for(const [name,data,n] of [['position',coords,3],['color',colors,3],['plantFlex',flex,3],['blade',veins,2]])
      geo.setAttribute(name,new T.Float32BufferAttribute(data,n));
    geo.setIndex(faces);geo.computeVertexNormals();geo.computeBoundingSphere();
    geo.boundingSphere.radius+=.1;
    return geo;
  }
  return {vertex,lathe,leaf,strip,geometry};
}

function thicket(seed,coarse=false){
  const {leaf,lathe,geometry}=builder(coarse),r=random(seed);
  const greens=[0x66832f,0x48672a,0x668d39,0x8ba140,0x386342,0x58772d];
  for(let i=0;i<12;i++){
    const angle=i*turn+.24*r(),length=i<3?.17:.32+r()*.19;
    const h=i<3?.57+r()*.18:.28+r()*.26;
    const cane=t=>shift([0,0,0],angle,length*t,h*(t*1.94-t*t*.94));
    let last=cane(-.12);
    for(let j=1;j<=6;j++){
      const t=j/6,p=cane(t),bend=t*.032;
      lathe(last,p,coarse?3:5,[[0,.013-t*.007,0x66432a,.91,bend-.032/6],[1,.012-t*.007,0x877134,1,bend]]);
      last=p;
      if(j<2)continue;
      const a=angle+(j%2?1:-1)*(1.42-.7*t);
      for(let k=-1;k<=1;k++){
        const l=.12+r()*.074;
        leaf(p,a+k*.99,l,l*.329,(r()-.38)*.14, pick(r,greens),bend);
      }
      if(j!==4&&j!==6)continue;
      // Redcurrant racemes. Fruits darken as they ripen near the shoulder.
      const q=shift(p,a+PI,.054,-.032),tip=shift(q,angle,.014,-.117);
      lathe(p,q,4,[[0,.0034,0x7d7034],[1,.0023,0x7d7034]],bend);
      lathe(q,tip,4,[[0,.0023,0x828032],[1,.001,0x605320]],bend);
      const ripe=r()>.22;
      for(let k=0;k<7;k++){
        const radius=.017+r()*.005;
        const f=shift(shift(q,angle,k*.002,-k*.018),k*turn,k===6?.002:.021);
        const fruit=ripe?pick(r,[0x990e25,0xc41a29,0xdc2332,0xb01023]):pick(r,[0xf6582e,0xe68a39,0xec452e]);
        if(coarse){
          if(k%2===0)lathe(shift(f,0,0,-radius),shift(f,0,0,radius),4,[
            [0,0,fruit,.65],[.5,1.3*radius,fruit],[1,0,fruit,1.1]],bend);
        }else lathe(shift(f,0,0,-radius),shift(f,0,0,radius),7,[
          [0,.0002,0x3a1f1b],[.09,.59*radius,fruit,.67],[.43,radius,fruit,.92],
          [.77,.87*radius,fruit],[.98,radius*.31,fruit,1.18],[1,0,fruit]],bend);
      }
    }
  }
  return geometry();
}

function patch(food,land){
  const {vertex,lathe,leaf,strip,geometry}=builder(),r=random(food.seed);
  const {kind,x,z}=food,burrow=kind==='burrow',mud=kind==='wallow';
  const radius=burrow?.64:mud?1.39:.48;
  const slope=Math.atan2(land.heightAt(x,z-.55)-land.heightAt(x,z+.55),land.heightAt(x-.55,z)-land.heightAt(x+.55,z));
  const dir=burrow?slope:r()*tau;
  function local(u,v,h){
    const X=x+cos(dir)*u-sin(dir)*v,Z=z+sin(dir)*u+cos(dir)*v;
    return [X,land.heightAt(X,Z)+h,Z];
  }
  const at=(a,d,h)=>local(cos(a)*d,sin(a)*d,h);
  // Each concentric ring samples the same terrain triangles as the feet.
  // A raised lip of churned earth hides the edge on uneven ground.
  const count=mud?42:28;
  let prev;
  const palette=mud?[0x61432f,0x553722,0x67412a,0x6d482f,0x7b5838,0x725233]:[0x4c3725,0x60402a,0x805332,0x775237,0x827043,0x756238];
  for(let j=0;j<6;j++){
    const ring=[];
    for(let k=0;k<count;k++){
      const a=k*tau/count,d=radius*[0,.28,.56,.78,.91,1][j]*(1+.07*sin(5*a)+.08*cos(3*a)+.038*sin(11*a));
      const height=mud?[.035,.032,.032,.072,.053,-.022][j]:[.04,.048,.036,.03,.022,-.02][j];
      const p=local(cos(a)*d,sin(a)*d*(mud?.76:1),height+(j>2?.035:.008)*r());
      ring.push(vertex(p,palette[j],j===0?.91:.74+.43*r(),0,0,-2));
    }
    if(prev)for(let k=0;k<count;k++){
      const n=(k+1)%count;
      strip(prev[k],prev[n],ring[k],ring[n]);
    }
    prev=ring;
  }
  if(burrow){
    // A dark throat recessed into a bank of soil, opening downhill.
    let last;
    for(const [u,rad,c] of [[.014,0,0x0c0704],[.11,.162,0x110a05],[.185,.193,0x352114],[.178,.22,0x795236],[.056,.302,0x927349],[-.18,.323,0x815839],[-.52,.45,0x5d482c]]){
      const arch=[];
      for(let k=0;k<19;k++){
        const a=k*PI/18,f=1+r()*.06;
        arch.push(vertex(local(u,rad*f*cos(a),u<-.48?-.04:.021+rad*f*sin(a)*1.05),c,.63+.55*r(),0,0,-2));
        if(k&&last)strip(last[k-1],last[k],arch[k-1],arch[k]);
      }
      last=arch;
    }
    for(let k=0;k<19;k++){
      const a=.29+2.55*r(),side=cos(a);
      const foot=local(-.21+r()*.24,.317*side,.322*sin(a));
      for(let j=0;j<7;j++)leaf(foot,j*turn,.06+.06*r(),.011,.03+.12*r(),pick(r,[0x425b26,0x6b7e30,0x958644,0x6d642d]));
    }
  }
  if(mud)for(const [u,v,w] of [[-.29,.19,.28],[.19,.12,.132],[.07,-.24,.215]]){
    const centre=vertex(local(u,v,.049),0x504234,1,0,0,-4),edge=[];
    for(let k=0;k<=21;k++){
      const a=k*tau/21,d=w*(1+.16*sin(4*a+.2));
      edge.push(vertex(local(u+d*cos(a),v+d*sin(a)*.6,.0465),0x635442,1,0,1,-4));
      if(k)strip(centre,centre,edge[k-1],edge[k]);
    }
  }
  for(let j=0;j<26;j++){
    const a=j*turn, d=radius*(.69+r()*.29);
    const p=local(cos(a)*d,sin(a)*d*(mud?.76:1),d>radius*.91?.016:mud?.062:.031),l=.075+r()*.114;
    if(j%2===0){
      const col=pick(r,[0x795a2b,0xbd883e,0x925a24,0x75612f,0x656d28]);
      leaf(p,a+1,l,l*.29,.014,col,0,true);
    }else{
      const c=pick(r,[0x594432,0x5d5549,0x735c47]),w=.024+r()*.046;
      lathe(shift(p,0,0,-w),shift(p,0,0,.46*w),5,[[0,0,c],[.57,w,c,.64],[1,w*.42,c],[1,0,c]]);
    }
  }
  if(kind==='nuts')for(let i=0;i<15;i++){
    const p=at(i*turn,.36*Math.sqrt(r()),.071),q=shift(p,tau*r(),.053,(r()-.41)*.033);
    const c=pick(r,[0x94602b,0xbd7c36,0xb67c22,0x8a451f]);
    lathe(p,q,9,[[0,0,c],[.15,.017,c],[.44,.021,c,1.13],[.65,.02,c],[.63,.024,0x52321a],[.78,.025,0x9c7542],[1,.014,0x74552e],[1.08,.003,0x543115],[1.25,.002,0x533019]]);
  }
  return geometry();
}

function surface(){
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.78,side:T.DoubleSide});
  mat.onBeforeCompile=s=>{
    s.vertexShader='attribute vec2 blade; varying vec2 vBlade;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvBlade=blade;');
    s.fragmentShader='varying vec2 vBlade; uniform float elderClock;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      if(vBlade.y>=0.){
        float edge=abs(vBlade.x), t=vBlade.y;
        float rib=abs(fract((t-edge*.105)*5.)-.5);
        float veins=(1.-smoothstep(.01,.064,rib))*(1.-edge);
        float detail=1.-smoothstep(.012,.065,fwidth(t));
        diffuseColor.rgb+=diffuseColor.rgb*vec3(.74,.55,.31)*detail*
          (.56*veins+1.-smoothstep(.0,.039,edge));
      }else if(vBlade.y< -2.5){
        vec2 uv=vPlantRest.xz;
        float t=elderClock*2.;
        vec2 wave=vec2(sin(uv.x*31.+uv.y*14.+t),sin(uv.y*46.+uv.x*8.-t*.73));
        wave+=vec2(.67*sin(uv.y*66.+t),.68*cos(uv.x*35.-t));
        vec3 rippled=normalize(vec3(wave.x*.071,1.,wave.y*.068));
        vec3 viewRay=normalize(cameraPosition-vPlantRest);
        vec3 reflection=reflect(-viewRay,rippled);
        float sky=pow(1.-max(0.,dot(viewRay,rippled)),3.);
        float glint=pow(max(0.,dot(reflection,elderSun)),90.)*elderDay;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.38,.65,.87),(.14+.64*sky)*.45);
        diffuseColor.rgb+=vec3(glint*1.8+.012*wave.x+.008*wave.y);
      }else if(vBlade.y< -1.5){
        vec2 s=vPlantRest.xz+vPlantRest.y*vec2(.4,.61);
        vec3 h=fract(floor(vPlantRest*171.)*vec3(.1031,.103,.0973));
        h+=dot(h,h.yzx+33.33);
        float dirt=fract((h.x+h.y)*h.z);
        float detail=1.-smoothstep(.005,.04,length(fwidth(s)));
        diffuseColor.rgb*=1.+detail*(.56*(dirt-.5)+.08*sin(s.x*86.+s.y*15.));
      }
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      if(vBlade.y< -2.5)roughnessFactor=.285;
      else if(vBlade.y<0. && diffuseColor.r>diffuseColor.g*3.4) roughnessFactor=.41;
    `);
  };
  weavePlants(mat,{fade:[34,52]});
  lightField(mat);
  return mat;
}

export function createForage(scene,land,foods){
  const material=surface(),group=new T.Group();
  group.name='Forest food and shelter';scene.add(group);
  const ground=[],sites=[],bins=new Map(),views=[];
  const key=(x,z)=>(x>>3)*512+(z>>3);
  for(const f of foods){
    if(!['berries','nuts','burrow','wallow'].includes(f.kind))continue;
    const r={berries:.56,nuts:.52,wallow:1.49,burrow:.69}[f.kind]+.24;
    for(const x of [f.x-r,f.x+r])for(const z of [f.z-r,f.z+r]){
      const id=key(x,z);
      if(!bins.has(id))bins.set(id,new Map());
      bins.get(id).set(f,r);
    }
    if(f.kind==='berries'){
      const rand=random(f.seed);
      const matrix=new T.Matrix4().makeRotationY(tau*rand()).scale(new T.Vector3().setScalar(.85+rand()*.29));
      matrix.setPosition(f.x,land.heightAt(f.x,f.z),f.z);
      sites.push({f,matrix,variant:Math.abs(f.seed%2)});
    }else ground.push({f,mesh:null});
  }
  function surfaceAt(x,z){
    const sample=land.surfaceAt(x,z),patches=bins.get(key(x,z));
    if(sample.grass&&patches)for(const [f,r] of patches){
      const sq=(x-f.x)**2+(z-f.z)**2;
      if(sq<r*r)sample.grass*=T.MathUtils.smoothstep(sq,(r-.3)**2,r*r);
    }
    return sample;
  }
  function setup(mesh,name){
    mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;
    mesh.customDepthMaterial=plantShadows(material);group.add(mesh);
    return mesh;
  }
  for(let i=0;i<4&&sites.length;i++){
    const mesh=setup(new T.InstancedMesh(thicket(726+(i%2)*3809,i>=2),material,sites.length),'Redcurrant bushes');
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.count=0;
    views.push(mesh);
  }
  const distance=(p,f)=>(p.x-f.x)**2+(p.z-f.z)**2+(p.y-f.y)**2;
  function update(camera,clock,quality=1){
    const p=camera.position;
    const detail=[12,18,24][quality]**2;
    for(const mesh of views)mesh.count=0;
    for(const {f,matrix,variant} of sites){
      const d=distance(p,f);
      if(d>65*65)continue;
      const mesh=views[variant+(d>detail?2:0)];
      mesh.setMatrixAt(mesh.count++,matrix);
    }
    for(const mesh of views){
      mesh.visible=mesh.count!==0;
      if(mesh.visible){mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();}
    }
    let closest=null,best=65*65;
    for(const site of ground){
      const {f}=site,d=distance(p,f);
      if(!site.mesh&&d<best){best=d;closest=site;}
      if(!site.mesh)continue;
      site.mesh.visible=d<65*65;
      if(d>101*101){
        group.remove(site.mesh);site.mesh.geometry.dispose();site.mesh=null;
      }
    }
    if(closest){
      const f=closest.f;
      closest.mesh=setup(new T.Mesh(patch(f,land),material),f.kind);
    }
  }
  return {surfaceAt,update};
}
