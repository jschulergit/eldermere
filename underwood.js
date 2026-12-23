import * as T from 'three';
import {weavePlants,foliageUniforms} from './foliage.js';

// Clearings for fallen timber, tagged by the position of the broken end,
// direction along the trunk, length and radius.
export const clearings=[
  [118.2,6.55,3.44,3.77,.43],[109,-13.5,2.13,4.8,.35],[108.4,76.9,2.9,3.7,.32],
  [92,-2.4,.6,4.4,.36],[-219,53,2.42,4,.39],[-195,-46,.5,4.5,.31],
  [106,-171,.86,4.2,.48],[-271,-264,-.38,5.2,.51],[53,110,1.6,3.6,.36],
  [303,159,1.57,3.9,.35],[315,-390,2.4,3.7,.34],[192,905,.2,3.6,.37]
];
const {cos,sin,PI}=Math,tau=PI*2,golden=2.39996323;
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const at=(p,x,y,z)=>[p[0]+x,p[1]+y,p[2]+z];
const move=(p,a,r,y)=>at(p,r*cos(a),y,r*sin(a));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>{const l=Math.hypot(...a);return a.map(x=>x/l);};

// Leave a few open spaces in the existing grass for leaf litter and fallen branches.
export function woodlandFloor(surfaceAt){
  const sites=clearings.map(([x,z,a,l])=>[x+.46*l*cos(a),z+.46*l*sin(a)]);
  return function(x,z){
    const sample=surfaceAt(x,z);
    if(!sample.grass)return sample;
    for(const [u,v] of sites){
      if(Math.abs(x-u)>3.6||Math.abs(z-v)>3.6)continue;
      const d=(x-u)**2+(z-v)**2+.6*sin(4*x-2*z);
      sample.grass*=Math.min(1,.087+Math.max(0,d-2.1)*.135);
    }
    return sample;
  };
}
export function createUnderwood(scene,land,wood){
  const group=new T.Group();group.name='Woodland floor and hill scrub';scene.add(group);
  const foliage=(near,far)=>weavePlants(new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true}),{fade:[near,far]});
  const floor=foliage(54,74),wall=foliage(110,146),scrub=foliage(126,168);
  const bark=new T.MeshLambertMaterial({...wood,vertexColors:true,side:T.DoubleSide});
  const batches=[];
  let seed=34091;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const color=new T.Color(),pick=a=>a[Math.floor(rand()*a.length)];
  const ground=(x,z,y=0)=>[x,land.heightAt(x,z)+y,z];
  let positions=[],colors=[],uv=[],indices=[],flex=[];
  function point(p,c,f=1,bend=0,transmission=0,dew=0){
    positions.push(...p);color.setHex(c).multiplyScalar(f);
    colors.push(color.r,color.g,color.b);
    flex.push(Math.round(bend*65535),Math.round(transmission*65535),Math.round(dew*65535));
    return positions.length/3-1;
  }
  function quad(a,b,c,d){indices.push(a,b,c,c,b,d);}
  function bed(name,mat=floor,reach=74){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    if(mat===bark)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    else g.setAttribute('plantFlex',new T.Uint16BufferAttribute(flex,3,true));
    g.setIndex(indices);g.computeVertexNormals();g.computeBoundingSphere();
    if(mat!==bark)g.boundingSphere.radius+=.27;
    const m=new T.Mesh(g,mat);m.name=name;m.receiveShadow=true;m.castShadow=mat===bark;group.add(m);
    batches.push({m,reach});
    positions=[];colors=[];uv=[];indices=[];flex=[];
  }
  // Axial ring profiles for branches, torn bark, conks and mushroom gills.
  function turn(p,q,rings,n,rough=0,tiles=1){
    const v=q.map((x,i)=>x-p[i]),d=unit(v);
    const l=Math.hypot(...v),right=unit(cross(d,Math.abs(d[1])>.93?[1,0,0]:[0,1,0])),up=cross(d,right);
    let prev;
    for(const [t,r,c,f=1,bend=0] of rings){
      const base=positions.length/3;
      for(let i=0;i<=n;i++){
        const a=i*tau/n,grain=sin(5*a)+.73*cos(3*a)+.48*sin(11*a);
        const radius=r*(1+rough*(grain+.21*sin(7*t+3*a)));
        const xyz=p.map((x,j)=>x+v[j]*t+radius*(right[j]*cos(a)+up[j]*sin(a)));
        const id=point(xyz,c,f*(1+rough*grain),bend);
        uv.push(tiles*i/n,.59*t*l);
        if(prev!==undefined&&i)quad(prev+i-1,prev+i,id-1,id);
      }
      prev=base;
    }
  }
  function twig(p,q,r,c,start=0,tip=0){
    const rings=[[0,r,c,.74,start]];
    if(tip>0&&r>.025)rings.push([.5,r*.75,c,.87,(start+tip)*.5]);
    rings.push([1,r*.49,c,1,tip]);
    turn(p,q,rings,5,.05);
  }
  const bead=(p,r,h,c,n=6,bend=0)=>turn(at(p,0,-h,0),at(p,0,h,0),[[0,.001,c,.53,bend],[.37,r,c,.82,bend],[.78,r*.86,c,1,bend],[1,.001,c,1.08,bend]],n,.09);
  // Tip travel per metre of leaf, transmission, moisture retention, lobes.
  // Pinecone scales and fallen leaves keep their original resting pose.
  const scale=[0,0,0],fallen=[0,0,.18,true],mossTip=[.08,.21,.71];
  const ivyLeaf=[.14,.78,.81,true],blade=[.24,.91,.92],needles=[.11,.49,.58];
  function leaf(p,a,l,w,h,c,[travel,transmission,dew,lobed]=scale,anchor=0){
    const side=a+PI/2,mid=move(p,a,l*.42,h*.46+w*.35),tip=move(p,a,l,h);
    const vertex=(q,f,t)=>point(q,c,f,anchor+t*l*travel,transmission,dew);
    const base=vertex(p,.52,0),ridge=vertex(mid,1.27,.23),end=vertex(tip,1,1);
    for(const s of [-1,1]){
      const edge=vertex(move(mid,side,s*w,-.32*w),.88,.42);
      indices.push(base,edge,ridge,ridge,edge,end);
      if(lobed){
        const wing=vertex(move(move(p,a,-l*.17,h*.08),side,s*w*.79,-w*.15),.81,.17);
        const lobe=vertex(move(move(mid,a,-l*.17,0),side,s*w*1.29,-w*.69),1.03,.48);
        indices.push(base,wing,lobe,base,lobe,edge);
      }
    }
  }
  function ivy(line,n,size){
    let prev=line(0);
    for(let i=1;i<=n;i++){
      const t=i/n,p=line(t),a=2.4*i+rand()*.5;
      twig(prev,p,.009*size,0x5c6130);
      for(let j=0;j<3;j++){
        const k=a+j*2.06,r=size*(.075+rand()*.07)*(1-.41*t**5);
        leaf(p,k,r,r*.62,-r*(.26+rand()),pick([0x44652c,0x748d3c,0x4b782c,0x3c5c22,0x829644]),ivyLeaf);
      }
      prev=p;
    }
  }
  function mushroom(p,h,hue){
    const q=at(p,h*.12,h,h*.11);
    turn(p,q,[[0,h*.15,0x594020],[.18,h*.115,0xb39461],[.38,h*.093,0xe2c590],[.67,h*.071,0xffeaca],[.74,h*.14,0xe8d4af],[.76,h*.076,0xffe7cb],[1,h*.092,0xf5dfb0]],8,.05);
    const r=h*(.35+.17*rand());
    const top=at(q,-.05*h,h*.38,.04*h);
    turn(q,top,[[0,.009,0xa68d66],[.08,r*.69,0xffddb1],[0,r,0xffefc9],[.15,r*1.015,hue,.65],[.66,r*.79,hue],[.94,r*.41,hue,1.24],[1,.001,hue]],16,.034);
    for(let i=0;i<15;i++){
      const a=tau*i/15;
      indices.push(point(q,0xab7c44),point(move(q,a,r*.94,0),0xeccea1),point(move(q,a+.16,r*.59,-.014*h),0xd6a977));
    }
    if(hue===0xc33c1b)for(let i=0;i<10;i++){
      const t=rand()*.72;
      bead(move(top,i*2.4,r*t,-.38*h*.54*t*t),h*(.016+.024*rand()),.016*h,0xffefc7,4);
    }
  }
  function cone(p,a){
    const q=move(p,a,.154,.048);
    turn(p,q,[[0,.021,0x513828],[.32,.05,0x654431],[1,.005,0x3c2417]],7);
    for(let j=0;j<25;j++){
      const f=j/26,k=j*2.4,o=mix(p,q,f),r=.056*(1-f*.57);
      const end=move(o,a+PI/2,cos(k)*r,sin(k)*r);
      leaf(end,a,.041,.017,.013,j%2?0xa07540:0x916239);
    }
  }
  for(const [x,z,a,l,r] of clearings){
    const p=ground(x,z,r*.84),q=ground(x+cos(a)*l,z+sin(a)*l,r*.65);
    const stump=ground(x+cos(a+1.53)*1.61,z+sin(a+1.53)*1.61,-.22);
    const crown=at(stump,.05,r*2.93,.01),R=r*.87;
    turn(p,q,[[0,r,0xc3b59a],[.08,r*1.04,0xdeccaf],[.46,r*.95,0xc4d09a],[.73,r*.84,0xe5d5b7],[1,r*.66,0xb8a186]],22,.06,2);
    turn(stump,crown,[[0,R*1.46,0x646641],[.29,R*1.18,0x9a945b],[.63,R,0xe5d5bf],[1,R*.95,0xf3e4c2]],23,.075,2);
    for(let j=0;j<7;j++){
      const b=j*tau/7;
      turn(mix(stump,crown,.45+rand()*.22),move(stump,b,.84,.13),[[0,.119,0xb3a275],[.55,.144,0xb1a469],[1,.052,0x978567]],6,.11);
    }
    const limb=mix(p,q,.6);
    turn(limb,move(limb,a+1.23,.61,.76),[[0,.165,0xc0b791],[.7,.094,0xd6caaa],[1,.073,0xbfa47c]],8,.05);
    bed('Fallen oak and snag',bark);
    // Broken ends with irregular concentric bands of early and late wood.
    for(const [o,tip,radius] of [[q,p,r],[stump,crown,.96*R],[p,q,r*.66]]){
      const bands=[[0,radius,0x65442a],[.035,radius*.9,0xb69360]];
      for(let j=25;j>=0;j--)bands.push([.038+.002*rand(),.001+radius*.034*(j+rand()*.47),j%2?0xb08357:0x9e7349]);
      turn(tip,tip.map((v,i)=>v+(v-o[i])*.12),bands,21,.058);
    }
    // Irregular mats of moss break up the exposed top of the log.
    for(let j=0;j<148;j++){
      const t=rand(),v=rand()*1.94-.97;
      if(sin(19*t+v)<-.48)continue;
      const rad=r*(1.015-.31*t),m=move(mix(p,q,t),a+PI/2,rad*sin(v),rad*cos(v));
      const moss=pick([0x6b771f,0x5f762b,0x425729,0x85913c,0x516929]);
      bead(m,.045+.069*rand(),.028+rand()*.019,moss);
      for(let k=0;k<15;k++){
        const off=move(m,k*golden,rand()*.103,.016+rand()*.027);
        leaf(off,k*golden,.031,.009,.02+.035*rand(),k%3?moss:0x96ac42,mossTip);
      }
    }
    ivy(t=>move(mix(stump,crown,t),t*3.67+1.4,R*(1.31-.29*t),0),23,1.14);
    for(let k=0;k<6;k++){
      const t=rand()*.46+.18,s=move(mix(p,q,t),a-PI/2,r*(.97-.26*t),.043+rand()*.13);
      bead(s,.07+.066*rand(),.027,pick([0xb87632,0xb9965c,0xedbb6e]),10);
    }
    for(const t of [.1,.41,.78]){
      const origin=move(mix(p,q,t),a-PI/2,r+.27+rand()*.34,0);
      const hue=pick([0xb86621,0xb97732,0xc33c1b,0x8e4c29]);
      for(let j=0;j<6;j++){
        const o=move(origin,j*golden,Math.sqrt(j)*.144,0);
        const h=(.26+.078*rand())*(1-.115*j);
        mushroom(ground(o[0],o[2],-.037),h,j%4===0?0xc33c1b:hue);
        const root=ground(o[0],o[2]);
        for(let k=0;k<10;k++)leaf(root,k*golden,.125,.013,.07+rand()*.095,0x53732c,blade);
      }
    }
    for(let j=0;j<285;j++){
      const u=move(mix(p,q,rand()),a+PI/2,(rand()-.5)*3,0),o=ground(u[0],u[2],.012+rand()*.033);
      const b=tau*rand();
      if(j%29===0)cone(at(o,0,.016,0),b);
      else if(j%15===0)twig(o,move(o,b,.46,.025),.014,0x714c2e);
      else leaf(o,b,.1+rand()*.122,.042,.017,pick([0x876730,0x8e581e,0xbaa13b,0x806335,0x6c5819]),fallen);
    }
    bed('Leaf litter, bracket fungi and mushrooms');
  }

  // Ivy hugs the faces of individual courses on the broken watchtower.
  const base=land.heightAt(310,145);
  for(const [face,h] of [[1,8],[2,9],[3,6],[4,8],[6,7],[7,6],[10,3],[14,4],[19,3],[20,4]]){
    const a=face*tau/22;
    for(let j=0;j<6;j++){
      const reach=h*(.6+rand()*.39);
      ivy(t=>{
        const y=reach*t-.18,side=(j-2.5)*.209+.142*sin(8*t+5*j)+.16*sin(4*y+j);
        const radius=face%3===1&&Math.abs(side)<.67?9.32:y<1.85?8.67:8.28;
        return [310+sin(a)*radius+side*cos(a),base+y,145+cos(a)*radius-side*sin(a)];
      },Math.floor(reach*9),1.81);
    }
  }
  bed('Watchtower ivy',wall,146);

  for(const [x,z,a] of [[312,-404,.1],[319,-405,.25],[322,-391,-.45],[311,-398,-.42],
    [328,167,-.3],[336,161,.4],[346,179,.06],[300,177,.12],[205,918,-1.7],
    [-437,-482,.35],[245,-538,.4],[446,462,.05],[673,-206,.8]]){
    // Low, bent junipers with sprays of scale leaves swept to leeward.
    for(let n=0;n<3;n++){
      const root=ground(x+rand()*3,z+rand()*2,-.15);
      for(let i=0;i<11;i++){
        const b=a+sin(i*2.4)*1.3,mid=move(root,b,.33+rand()*.27,.48+rand()*.68),tip=move(mid,b,.55+rand()*.34,.02+rand()*.36);
        // Each daughter inherits exactly the bend at the point where it
        // joins its parent. The first ring of every bush stays fixed.
        const elbow=.028*(mid[1]-root[1]),outer=elbow+.066+.045*(tip[1]-mid[1]);
        twig(root,mid,.064,0x5a392b,0,elbow);twig(mid,tip,.038,0x755444,elbow,outer);
        for(let j=0;j<16;j++){
          const o=mix(mid,tip,j/18),k=b+(j%2?1:-1)*rand()*1.2;
          const end=move(o,k,.27+rand()*.14,.04+rand()*.26);
          const start=elbow+(outer-elbow)*j/18,extra=.027+.059*(end[1]-o[1]);
          twig(o,end,.013,0x4c5b30,start,start+extra);
          for(let v=0;v<12;v++){
            const prong=k+sin(v*golden)*.98,spray=mix(o,end,v/12);
            leaf(spray,prong,.11+rand()*.079,.018,.02+rand()*.096,pick([0x2e543b,0x426747,0x516b44,0x4d6447,0x597e61]),needles,start+extra*v/12);
          }
          if(j%6===1)bead(at(end,0,-.017,0),.016,.018,0x536482,6,start+extra);
        }
      }
    }
    bed('Windswept junipers',scrub,168);
  }
  // Tree-local scatter stays deterministic when the player doubles back.
  // Each small patch is a single mesh created at walking distance.
  const local=new Map(),litter=foliage(12.2,17.3);
  const yAt=land.fineHeight||land.heightAt;
  function duff(tree){
    const {x,z,h,type}=tree,pine=type==='pine',r=h*.022;
    seed=(Math.abs(x*211.41+z*731.793+tree.seed*12569)*65536)>>>0;
    const root=[x,yAt(x,z),z],start=tau*rand();
    const anchor=(a,d,y=0)=>{
      const [u,,v]=move(root,a,d,0);
      return [u,yAt(u,v)+y,v];
    };
    // Fallen needles and broad leaves in sheltered drifts near the trunk.
    for(let j=0;j<(pine?387:152);j++){
      const a=start+j*golden,d=r+.075+Math.pow(rand(),1.35)*(1.41+.58*sin(a*3+start));
      const p=anchor(a,d,.006+.009*rand()),b=a+rand()*4.6;
      if(j%63===0){
        if(pine&&j%2)cone(at(p,0,.024,0),b);
        else{
          const q=anchor(a+.21,d+.12,.009);
          twig(p,q,.009,0x714f34);
          twig(mix(p,q,.63),move(q,a,.064,.027),.005,0x614124);
        }
      }else if(pine){
        const c=pick([0xa26c32,0x765732,0x936b38,0x956639]);
        indices.push(point(p,c,.54),point(move(p,b+.14,.026,.004),c,.92),point(move(p,b,.074+rand()*.058,.003),c));
      }else leaf(p,b,.057+.074*rand(),.031+.014*rand(),.009+.027*rand(),pick([0x694318,0xa27339,0x936422,0x865835,0x714618]),fallen);
    }
    if(rand()<.44){
      const a=rand()*tau,d=r+.18+rand()*.65;
      const c=pick([0xa96325,0x885334,0xc59451,0x9f5a2a,0x7b4331,0xc33c1b]);
      for(let j=0;j<6;j++)mushroom(anchor(a+.47*rand(),d+.25*rand(),-.012),.078+rand()*.111,c);
    }
    if(!pine&&rand()<.42){
      const length=Math.min(h*.13,1.65);
      ivy(t=>move(root,start+t*3.2+sin(8*t)*.27,r*(1.1-.4*t),length*t-.032),Math.ceil(14*length),.74);
    }
    for(let j=0;j<18;j++){
      const a=start+j*.105,d=r+.062+rand()*.32,p=anchor(a,d);
      const c=pick([0x6b762d,0x546324,0x506329,0x445727]);
      bead(p,.032+rand()*.053,.028,c,7);
      for(let k=0;k<8;k++)leaf(move(p,k*golden,rand()*.053,.018),k*golden,.022,.009,.014+rand()*.029,c,mossTip);
    }
    bed('Forest duff • needles, litter, moss and fungi',litter,18);
    return batches.pop().m;
  }
  const cells=new Map(),cell=(x,z)=>x*4096+z;
  for(const t of land.trees){
    if(t.h<5||t.y<.94||t.y>152||land.trailAt(t.x,t.z)>.12)continue;
    const key=cell(Math.floor(t.x/18),Math.floor(t.z/18));
    if(!cells.has(key))cells.set(key,[]);
    cells.get(key).push(t);
  }
  function updateDuff(eye,cinematic){
    const distance=t=>(t.x-eye.x)**2+(t.y-eye.y)**2+(t.z-eye.z)**2;
    for(const [t,m] of local){
      const d=distance(t);
      if(!cinematic||d>28**2){
        m.removeFromParent();m.geometry.dispose();local.delete(t);
      }else m.visible=d<21**2;
    }
    if(!cinematic)return;
    let closest=null,best=18**2;
    const x=Math.floor(eye.x/18),z=Math.floor(eye.z/18);
    for(let i=x-1;i<=x+1;i++)for(let j=z-1;j<=z+1;j++){
      const list=cells.get(cell(i,j));if(!list)continue;
      for(const t of list){
        const d=distance(t);
        if(d<best&&!local.has(t)){best=d;closest=t;}
      }
    }
    if(closest)local.set(closest,duff(closest));
  }
  return {update(camera,cinematic){
    updateDuff(camera.position,cinematic);
    const scale=foliageUniforms.elderReach.value;
    for(const {m,reach} of batches){
      const {center,radius}=m.geometry.boundingSphere;
      // Keep fallen timber behind the end grain and moss, even on Ultra.
      const distance=reach*(m.material===bark?Math.max(1,scale):scale);
      m.visible=center.distanceToSquared(camera.position)<(radius+distance)**2;
    }
  }};
}
