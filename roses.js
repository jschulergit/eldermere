import * as T from 'three';
import {lightField} from './lamps.js';
import {weavePlants,plantShadows} from './foliage.js';

// Plant in the Priory's own coordinates, with the door on the positive Z wall.
// The bushes below the stained glass sit lower than the climbing canes.
export function createRoses(scene,land){
  const church=scene.getObjectByName('Priory of the Star');
  const garden=new T.Group();
  garden.name='Priory rose garden';
  church.add(garden);
  const {sin,cos,PI}=Math,tau=2*PI;
  let seed=81612;
  const r=(lo=0,hi=1)=>lo+(hi-lo)*(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  const pick=items=>items[Math.floor(r(0,items.length))];
  const add=(p,x,y,z)=>[p[0]+x,p[1]+y,p[2]+z];
  const towards=(p,q,t)=>p.map((v,i)=>v+t*(q[i]-v));
  const radial=(p,a,rise,reach)=>add(p,reach*cos(a),rise,reach*sin(a));
  const norm=v=>{const length=Math.hypot(...v)||1;return v.map(c=>c/length);};
  const cross=(a,b)=>[a[1]*b[2]-b[1]*a[2],a[2]*b[0]-b[2]*a[0],a[0]*b[1]-b[0]*a[1]];
  const axes=d=>{
    const x=norm(cross(d,Math.abs(d[2])>.87?[1,0,0]:[0,0,1]));
    return [x,cross(x,d)];
  };
  const palette={
    crimson:[0xce1645,0xed1944,0xfc304b,0xe6082d],
    blush:[0xff816f,0xffb5ac,0xffacba,0xff6f95],
    cream:[0xffe3b3,0xfff7e2,0xffddd6,0xfff1ca],
    coral:[0xff7756,0xff9863,0xffad80,0xffc393],
    rose:[0xfa266d,0xfc407f,0xed3f7b,0xff7898],
    wine:[0xa90c45,0xd91956,0xd81532,0xed4364]
  };
  const leafColors=[0x395627,0x57782b,0x41842f,0x628335,0x779d44,0x47763b,0x567239];
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.81,side:T.DoubleSide});
  lightField(material);
  weavePlants(material,{fade:[86,128]});
  const sway=y=>.065*T.MathUtils.smoothstep(y,.045,1.46)*(1-.73*T.MathUtils.smoothstep(y,1.52,2.1));
  let vertices=[],indices=[],colours=[];
  const swatches=new Map();
  function vertex(p,col,f=1){
    if(!swatches.has(col))swatches.set(col,new T.Color(col));
    const c=swatches.get(col);
    colours.push(c.r*f,c.g*f,c.b*f);
    vertices.push(...p);return vertices.length/3-1;
  }
  function plot(name){
    if(!indices.length)return;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colours,3));
    g.setIndex(indices);g.computeVertexNormals();g.computeBoundingSphere();
    const bend=new Uint16Array(vertices.length);
    for(let j=0;j<vertices.length;j+=3){
      bend[j]=65535*sway(vertices[j+1]);bend[j+1]=45900;bend[j+2]=41400;
    }
    g.setAttribute('plantFlex',new T.BufferAttribute(bend,3,true));
    const mesh=new T.Mesh(g,material);
    mesh.customDepthMaterial=plantShadows(material);
    mesh.receiveShadow=mesh.castShadow=true;
    mesh.name='Roses · '+name;
    garden.add(mesh);
    vertices=[];indices=[];colours=[];
  }
  const strip=(a,b,c,d)=>indices.push(a,b,c,c,b,d);
  function cane(p,q,base,tip,color=0x496126){
    const b=norm(q.map((v,i)=>v-p[i])),[x,z]=axes(b);
    let first;
    for(let i=0;i<4;i++){
      const off=x.map((v,j)=>cos(i*PI*.5)*v+sin(i*PI*.5)*z[j]);
      const a=vertex(p.map((v,j)=>v+base*off[j]),color,.49);
      vertex(q.map((v,j)=>v+tip*off[j]),color,.91);
      if(i)strip(a-2,a,a-1,a+1);
      else first=a;
      if(i===3)strip(a,first,a+1,first+1);
    }
  }
  function leaf(p,a,len,h,color,fold=.2){
    const s=sin(a),c=cos(a),k=r(.89,1.24);
    const v=(x,y,z,f)=>vertex(add(p,len*(x*c-z*s*1.27),len*y+x*h,len*(x*s+z*c*1.27)),color,k*f);
    // A slight keel and separately lit halves keep the waxy leaves distinct.
    const i=v(0,0,0,.46);
    v(.32,.135,-.199,.69);v(.415,fold,0,1.14);v(.32,.148,.233,.9);
    v(.66,.11,-.217,.85);v(.66,.125,.185,1);
    v(1,0,0,1.05);
    indices.push(i,i+1,i+2,i,i+2,i+3,i+1,i+4,i+2,i+2,i+5,i+3,i+2,i+4,i+6,i+2,i+6,i+5);
  }
  function spray(p,a,len){
    const tip=radial(p,a,len*r(-.42,.54),len);
    cane(p,tip,.004,.002);
    const c=pick(leafColors);
    for(let j=0;j<2;j++){
      const root=towards(p,tip,.22+.38*j);
      for(const s of [-1,1])leaf(root,a+s*(1.23-j*.21),len*r(.68,.95),r(-.072,.096),c);
    }
    leaf(tip,a,len*.79,r(-.047,.09),c);
  }
  // Reusable flower heads. Petals grow in overlapping spirals, cupped at
  // their bases with a lifted outer rim, light edges and a warm inner fold.
  const heads=[];
  function rose(p,d,size,colors,openness){
    const n=norm(d);
    const col=pick(colors);
    const k=openness<.2?0:openness<.48?1:openness<.79?2:3;
    const pose=new T.Matrix4(),q=new T.Quaternion();
    q.setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(...n));
    q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),r(0,tau)));
    pose.compose(new T.Vector3(...p),q,new T.Vector3(size,size*r(.89,1.13),size));
    heads[k]??=[];heads[k].push([pose,new T.Color(col).multiplyScalar(r(1.06,1.48))]);
    for(let i=0;i<5;i++)leaf(p,i*1.257,size*.52,-size*.37,0x477528);
  }
  function faces(k){
    const opened=[.06,.44,.82,1][k];
    const layers=k===0?[5,4]:[6,6,5,4,3];
    for(let j=0;j<layers.length;j++){
      const count=layers[j],t=j/(layers.length-1),R=1-.87*t;
      for(let i=0;i<count;i++){
        const phase=tau*i/count+2.4*j,span=PI/count*(1.34+.19*t);
        const curl=r(.01,.15),h=r(.96,1.1);
        let prev;
        const steps=k===0||j>0?2:3;
        const sectors=j<2&&k>0?4:3;
        for(let m=0;m<=steps;m++){
          const f=m/steps;
          const start=vertices.length/3;
          for(let n=0;n<=sectors;n++){
            const s=n*2/sectors-1;
            const a=phase+span*s*(.57+.43*f)+.52*f;
            const radius=R*(.08+.22*t+f*(.36+.59*opened)+.13*sin(PI*f)-
              f*f*(.14*s*s+.11*s)+curl*f**4-(1-opened)*.228*f**3);
            const height=(.01+t*.14+f*(.78-.49*opened+.098*t)+.166*sin(f*PI)-
              f*f*(.171*s*s+.127*s+.026*cos(6*s)*f)+curl*f)*h;
            const id=vertex([cos(a)*radius,height,sin(a)*radius],m===steps?0xfff9f4:0xffd4c7,
              (.22+.95*f+.18*s)*(1-.28*t));
            if(m&&n)strip(prev+n-1,prev+n,id-1,id);
          }
          prev=start;
        }
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colours,3));
    g.setIndex(indices);g.computeVertexNormals();
    vertices=[];indices=[];colours=[];
    const mesh=new T.InstancedMesh(g,material,heads[k].length);
    mesh.name='Roses · '+['Buds','Cupped','Open','Full'][k];
    const motion=new Float32Array(3*heads[k].length);
    heads[k].forEach(([pose,color],i)=>{
      mesh.setMatrixAt(i,pose);mesh.setColorAt(i,color);
      motion.set([sway(pose.elements[13]),.62,.74],3*i);
    });
    g.setAttribute('plantFlex',new T.InstancedBufferAttribute(motion,3));
    mesh.customDepthMaterial=plantShadows(material);
    mesh.castShadow=mesh.receiveShadow=true;
    garden.add(mesh);
  }
  function bush(x,z,height,width,col,branches=8){
    const p=[x,-.044,z];
    for(let j=0;j<7;j++){
      const a=j*2.4;
      spray(radial(p,a,r(.07,.24),r(.06,width*.62)),a,r(.183,.35));
    }
    // Rooted, arching ground leaves fill the gaps between taller canes.
    for(let j=0;j<10;j++){
      const a=j*2.4,o=radial(p,a,.03,width*(.75+.33*sin(a)));
      for(let k=0;k<8;k++)leaf(o,k*2.4,.12+.099*cos(6.97*k),.19+.13*sin(7*k+j),leafColors[(k+j)%leafColors.length],.37);
    }
    for(let j=0;j<branches;j++){
      const a=j*2.4+r(-.17,.17),span=width*r(.48,1.03);
      const shoulder=radial(p,a,height*.42,span*r(.53,.78));
      const end=radial(p,a,height*r(.69,1.1),span);
      cane(p,shoulder,.022,.011,0x614331);
      cane(shoulder,end,.012,.007);
      for(let i=0;i<6;i++){
        const pt=i<2?towards(p,shoulder,.37+.44*i):towards(shoulder,end,.08+(i-2)*.26);
        spray(pt,a+2.4*i,r(.153,.259));
      }
      const flower=radial(end,a,.113,.049);
      cane(end,flower,.007,.005);
      rose(flower,[cos(a)*.75,r(.34,1.2),sin(a)*.83+.45],r(.068,.105),col,r(.41,1.1));
      if(j%3===0){
        const b=a+.74,flower=radial(end,b,r(.09,.22),r(.14,.22));
        cane(towards(shoulder,end,.72),flower,.006,.005);
        rose(flower,[cos(b)*.68,1,sin(b)*.67],r(.048,.061),col,r(0,.29));
      }
    }
  }
  function climb(path,count,col,normal,density=3){
    let prev=path(0);
    for(let j=1;j<=count;j++){
      const t=j/count,q=path(t);
      cane(prev,q,.018*(1-.53*t),.015*(1-.57*t),j<count*.34?0x69472a:0x426121);
      const outward=normal(j),a=Math.atan2(outward[2],outward[0]);
      for(let k=0;k<density;k++)spray(q,a+(k%2?1:-1)*r(.25,1.55),r(.16,.229));
      if(j>3&&(j%2===0||j===count)){
        const angle=a+r(-1.06,1.06);
        const p=radial(q,angle,r(.022,.21),r(.132,.29));
        cane(q,p,.008,.005);
        rose(p,[cos(angle),r(.23,.84),sin(angle)],r(.069,.105),col,r(.35,1.14));
        if(j%6===0){
          const tip=radial(p,angle+.92,.084,.141);
          cane(q,tip,.007,.004);
          rose(tip,[cos(angle+.48),.81,sin(angle+.48)],.06,col,.16);
        }
      }
      prev=q;
    }
  }
  const {crimson,blush,cream,coral,wine,rose:pink}=palette;
  const front=()=>[0,.26,1];
  for(const s of [-1,1]){
    // The inner canes follow the actual two-centred Gothic portal. Leave
    // the lancets, rosette, steps and open doors clear.
    const radius=2.745,rise=3.414,curve=(radius*radius+rise*rise)/(2*radius);
    const apex=Math.asin(rise/curve);
    for(let j=0;j<3;j++){
      const length=j===0?(s<0?.97:.82):j===1?.66:.34;
      climb(t=>{
        const progress=t*(4.18+length*4.6);
        const f=Math.max(0,(progress-4.18)/4.6),a=apex*f;
        const x=radius-curve+curve*cos(a)+.092*j+.128*sin(progress*3.2+j*2.05);
        const y=Math.min(progress,4.18)+curve*sin(a)+.098*j*f;
        return [s*x,y,11.127+.056*cos(3*tau*t+2*j)];
      },j===0?31:j===1?23:16,j===1?blush:crimson,front);
    }
    climb(t=>[s*(5.96+.11*sin(17*t)),t*(s>0?4.7:5.38),10.981+.092*cos(13*t)],19,s<0?pink:cream,front);
    // Broad groups of contrasting cultivars on each side of the entrance.
    for(const [x,z,h,w,c] of [
      [3.6,11.43,1.45,.52,crimson],[4.62,11.52,1.17,.63,blush],[5.71,11.65,1.53,.65,pink],
      [6.25,12.38,1.15,.63,blush],[3.33,12.68,.91,.53,cream],[4.24,12.58,1.04,.65,coral],
      [5.55,13.12,1.22,.71,blush],[3.72,13.98,.93,.62,crimson],[4.87,14.34,1.41,.71,pink],
      [6.11,14.35,1.37,.51,cream],[3.32,15.29,1.21,.55,blush],[4.18,15.59,1.25,.52,cream],
      [5.27,15.61,1.12,.49,coral],[6.12,15.58,1.17,.51,wine]
    ])bush(x*s+r(-.094,.094),z+r(-.14,.12),h*r(.96,1.08),w,c);
    // Fallen petals on the path and the stone step.
    for(let i=0;i<115;i++){
      const x=s*r(1.61,3.75),z=r(13.08,16.95);
      leaf([x,.014,z],r(0,tau),r(.031,.066),r(-.007,.009),pick(pick([cream,pink,crimson,blush])),.21);
    }
  }
  plot('Entrance beds and climbing roses');
  for(const s of [-1,1]){
    for(let i=-2;i<=2;i++){
      const z=4.16*i;
      bush(6.87*s,z-.48,r(.88,1.33),.45,i%2?cream:blush,7);
      bush(6.95*s,z+.58,r(.83,1.26),.51,i%2?coral:crimson,7);
    }
    for(let i=-2;i<3;i++){
      const h=r(2.4,4.21),z=(i+.5)*4.16;
      const wall=t=>[s*(7.53+.07*cos(t*tau)+(t*h<.7?.09:0)),t*h,z+.234*sin(t*tau*1.6)];
      climb(wall,Math.floor(h*4.6),i%2?pink:crimson,()=>[s,.17,0],2);
    }
  }
  plot('Buttress roses');
  for(let k=0;k<4;k++)faces(k);
  const focus=new T.Vector3(-154,7,28);
  return {update(camera){
    garden.visible=camera.position.distanceToSquared(focus)<174*174;
  }};
}
