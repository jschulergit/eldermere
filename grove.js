import * as T from 'three';
import {treeInstances} from './forest.js';

// Individually sited trees along the river, over the uplands and at the ruins.
// Each entry is [east, south, height in metres, yaw, optional crown width].
// A willow's main fork leans along its local +X, out over the water.
export const stands={
  willow:[[-35,72,12.4,-.24],[35.8,66,11,2.91],[-19,104,9.2,-.4],[22,10,14.5,3.48],
    [74,-274,13.4,1.18],[163,-430,10.8,3.56],[-228,-287,14,.95],
    [-61,-261,9.1,1.54],[-33,-521,11,-1.9],[-277,-386,8.3,.36]],
  birch:[[111,75,12.4,.23],[113,69,15.2,2.55],[108,72,10.8,1.18],[106,83,12.8,4.1],
    [113,-21,14.1,.84],[116,-23,12.8,2.98],[108,-28,16,3.7],[109,-19,11,.3],
    [133,82,14.4,.46],[-91,115,12.5,2.63],[-95,116,10.9,1.28]],
  beech:[[95,-5,16,.28],[73,-22,18.1,3.6],[64,90,11.4,4.71]],
  oak:[[124,86,18,2.3,1.08],[102,-172,21,.4]],
  maple:[[-143,14,6.3,2.1],[55,95,7.1,.11]],
  scots:[[319,113,17.9,.25],[328,141,12.2,2.4],[333,134,16.7,1.98],[356,164,13.1,4.06],
    [390,150,14.1,.05],[410,158,15.9,2.74],[418,166,11.4,1.17],[400,170,12.3,3.26]],
  snag:[[296,135,10.3,.8],[304,157,6.7,-.64],[316,164,9.8,3.52],[294,152,4.1,1.94]]
};

const {sin,cos,PI}=Math, Y=new T.Vector3(0,1,0);
const point=(x,y,z)=>new T.Vector3(x,y,z);
const polar=(a,r,h=0)=>point(cos(a)*r,h,sin(a)*r);
const move=(p,a,r,h=0)=>p.clone().add(polar(a,r,h));
const mix=(a,b,t)=>a.clone().lerp(b,t);
const tau=2*PI;

function shape(kind,seed,nativeTerrain){
  let state=seed;
  const r=(a,b)=>a+(b-a)*(state=Math.imul(state,1664525)+1013904223>>>0)/4294967296;
  const p=[],n=[],uv=[],flex=[],rgb=[],ix=[],join=nativeTerrain?null:[],reduced=[];
  const will=kind==='willow', silver=kind==='birch', pine=kind==='scots', snag=kind==='snag';
  const old=kind==='oak', red=kind==='maple';
  const form=pine?1:red?3:2;
  const hue=will?[1.03,1.22,1.37]:pine?[.84,1.14,1.6]:silver?[1.23,1.32,1.01]:
    red?[.71,.135,.24]:old?[.91,.87,.8]:[.84,1.15,1.08];
  function vertex(q,norm,u,v,a,b,c,f,jx=0,jy=0,j=0){
    const i=p.length/3;
    p.push(q.x,q.y,q.z);
    norm.normalize();n.push(norm.x,norm.y,norm.z);
    uv.push(u,v);rgb.push(a,b,c);flex.push(f);join?.push(jx,jy,1,j);return i;
  }
  function quad(a,b,c,d){ix.push(a,b,c,c,d,a);}

  // Pass the ring length and physical radius to the woodland's bark material.
  // Parallel transport keeps the grain continuous through changes in direction.
  function limb(path,width,sides,scar=false){
    const ring=width[0]*tau,base=r(0,1),spurs=r(0,tau),crease=Math.floor(r(3,7));
    // Retain branch centres, lean and taper in the distance mesh. Take
    // fewer points around each cross section and omit fine bark markings.
    const cuts=sides>=12?7:sides>=6?4:3;
    let tangent,across,travel=0,last=[],prior;
    for(let k=0;k<path.length;k++){
      const q=path[k],radius=width[k],end=k===path.length-1;
      const axis=path[Math.min(path.length-1,k+1)].clone().sub(path[Math.max(0,k-1)]).normalize();
      if(k){
        travel+=q.distanceTo(path[k-1]);
        across.applyQuaternion(new T.Quaternion().setFromUnitVectors(tangent,axis)).normalize();
      }else{
        across=axis.clone().cross(Math.abs(axis.y)>.9?point(0,0,1):Y).normalize();
      }
      tangent=axis;
      const other=axis.clone().cross(across);
      const row=[],rim=[],scale=silver?(radius>.006?4.7:1.8):snag?1.18:1;
      const shade=scale*(k?1:.68)*r(.86,1.12);
      for(let i=0;i<=sides;i++){
        const a=i*tau/sides;
        const radial=across.clone().multiplyScalar(cos(a)).addScaledVector(other,sin(a));
        const knot=.12*sin(crease*a+spurs+.59*k)+.052*sin(3*a+spurs-k*.41);
        const w=radius*(1+knot*(old?1.25:.78));
        const splinter=scar&&end?(.95*cos(a*3+.7)+.53*sin(a*7))*w:0;
        const v=q.clone().addScaledVector(radial,w).addScaledVector(axis,splinter);
        rim.push(v);
        row.push(vertex(v,radial.clone().addScaledVector(axis,.047),ring*i/sides,base+travel+splinter,shade*(1+.82*knot),ring,radius,-1));
        if(k&&i)quad(last[i-1],last[i],row[i],row[i-1]);
      }
      if(k && (width[0]>.0014 || snag)){
        for(let j=0;j<cuts;j++){
          const a=Math.round(sides*j/cuts),b=Math.round(sides*(j+1)/cuts);
          reduced.push(last[a],last[b],row[b],row[b],row[a],last[a]);
        }
      }
      if(silver&&sides===11&&k>1&&k<7){
        // The dark, short lenticels on birch run around the trunk. Follow
        // each pair of trunk segments, including the taper and the lean.
        const dy=q.distanceTo(path[k-1]);
        for(let j=0;j<Math.ceil(410*dy);j++){
          const i=Math.floor(r(0,sides)),a=tau*(i+.5)/sides;
          const outward=across.clone().multiplyScalar(cos(a)).addScaledVector(other,sin(a));
          const o=r(.084,.92),reach=r(.22,1.08),l=r(0,1-reach),w=r(.00019,.00094)/dy;
          const pigment=r(.035,.34);
          const mark=(u,t)=>{
            const underside=mix(prior[i],prior[i+1],u),top=mix(rim[i],rim[i+1],u);
            const dot=mix(underside,top,t).addScaledVector(outward,.00026);
            return vertex(dot,outward,u*ring/sides,t*dy,pigment,ring,radius,-1);
          };
          const p0=mark(l,o),p1=mark(l+reach*.27,o+w),p2=mark(l+reach,o-.2*w);
          const p3=mark(l+reach*.67,o-w*.84);
          quad(p0,p1,p2,p3);
        }
      }
      prior=rim;
      if(scar&&end){
        const center=vertex(q.clone().addScaledVector(axis,-radius*.7),axis,0,0,1,ring,radius,-1,0,0,-1);
        for(let i=0;i<=sides;i++){
          const a=tau*i/sides,x=cos(a),y=sin(a);
          const t=vertex(rim[i],axis,x*radius,y*radius,1,ring,radius,-1,x,y,-1);
          if(i)ix.push(center,t-1,t);
        }
      }
      last=row;
    }
  }
  const trunk=old?.047:will?.035:red?.032:silver?.012:pine?.017:snag?.042:.026;
  const lean=will?.186:snag?-.081:r(-.069,.048);
  const foot=point(0,.008,0),fork=point(lean*.42,old?.218:will?.256:.31,.012);
  const crown=point(lean,snag?.853:pine?.924:will?.785:red?.747:.89,-.031);
  const main=[point(0,-.06,0),foot,point(.003,.057,-.004),mix(foot,fork,.6).add(polar(1.3,.018)),fork,
    mix(fork,crown,.26).add(polar(1.87,.023)),mix(fork,crown,.51).add(polar(2.77,.028)),
    mix(fork,crown,.76).add(polar(-1.7,.027)),crown];
  const radii=[1.83,1.59,1.13,1,.86,.73,.58,.38,snag?.31:.076];
  limb(main,radii.map(w=>w*trunk),old?21:silver?11:15,snag);
  // Buttresses spread tangentially, then dive back into the forest floor.
  const buttresses=old?12:silver?5:8;
  for(let i=0;i<buttresses;i++){
    const a=tau*i/buttresses+r(-.25,.25),l=trunk*r(3.5,6.2);
    const path=[move(main[2],a,.39*trunk,r(-.01,.04)),polar(a,trunk*1.32,.012),
      polar(a+.24,l*.62,-.001),polar(a+r(-.37,.45),l,-.047)];
    limb(path,[.43,.55,.26,.018].map(v=>v*trunk),7);
  }
  // Positions for the folded leafy sprays. Wood is indexed first so the
  // close trunk shares the same vertices as the rest of each tree.
  const sprays=[];
  function spray(origin,delta,width,tilt,bend,normal,shade){
    sprays.push({origin,delta,width,tilt,bend,normal,shade});
  }
  function fan(q,a,l,w,count,gain){
    const head=polar(a,.67,r(.38,1.16)).normalize();
    for(let i=0;i<count;i++){
      const angle=a+i*2.4+r(-.43,.43);
      const d=polar(angle,l*r(.35,1.08),l*r(-.37,.94)*(red?.61:1));
      if(i===0)d.set(l*cos(a)*.41,l*.92,l*sin(a)*.41);
      const direction=head.clone().addScaledVector(d,.65/l).normalize();
      spray(q,d,w*r(.68,1.16),r(-1.48,1.48),l*r(-.13,.11),direction,gain*r(.78,1.3));
    }
  }
  if(will){
    // Long, narrow hanging switches hang from the outermost branches,
    // leaving windows between separate skirts of foliage.
    for(let i=0;i<14;i++){
      const f=i/13,a=i*2.4+r(-.38,.38),spread=r(.28,.39)*(1-.44*f*f);
      const root=main[4+Math.floor(i/5)];
      const elbow=move(root,a+.17,spread*.57,r(.113,.231));
      const tip=move(crown,a,spread,r(-.22,.041)+.092*f);
      const arc=mix(elbow,tip,.55).add(polar(a-.87,.04,.06));
      limb([root,elbow,arc,tip],[.016,.012,.006,.0018],7);
      fan(arc,a,.17,.153,6,.98);
      for(let j=-1;j<=1;j++){
        const hook=move(tip,a+j*1.67,r(.063,.137),r(-.108,.026));
        const p0=j?arc:tip,shoulder=move(mix(p0,hook,.6),a,.02,.034);
        limb([p0,shoulder,hook],[.005,.003,.0008],4);
        fan(hook,a,.136,.108,5,.92);
        for(let k=0;k<4;k++){
          const angle=a+(k-1.5)*.82;
          const reach=r(.39,.92)*hook.y;
          let start=hook;
          const step=reach/4;
          for(let t=0;t<4;t++){
            const end=move(hook,angle,r(.035,.085)+.012*t,-step*(t+1));
            const d=end.clone().sub(start),nn=polar(a+r(-.38,.38),1,.23);
            spray(start,d.multiplyScalar(1.39),r(.041,.083)*(1-t*.135),r(-1.44,1.44),.002,nn,r(1,1.63));
            start=end;
          }
        }
      }
    }
    fan(crown,.4,.22,.22,15,1.25);
  } else if(pine){
    // A bare winding bole with the flat, lifted fans of mature Scots pine.
    for(let i=0;i<19;i++){
      const f=i/18,a=i*2.4+r(-.28,.28),start=main[4+Math.floor(f*3.8)];
      const spread=r(.14,.229)*(1-.38*f);
      const knee=move(start,a-.18,spread*.47,r(-.067,.044));
      const tip=move(crown,a,spread,-.378*(1-f)+r(-.05,.026));
      const bend=mix(knee,tip,.56).add(polar(a+.74,.015,-.04));
      limb([start,knee,bend,tip],[.0071,.0054,.0038,.001],6);
      fan(tip,a,.111,.119,8,r(.93,1.26));
      for(const sign of [-1,1]){
        const side=move(tip,a+sign*1.93,.078,r(-.035,.025));
        limb([bend,mix(side,bend,.36).addScaledVector(Y,-.022),side],[.0029,.002,.0006],4);
        fan(side,a+sign*.65,.081,.094,6,r(.98,1.25));
      }
    }
    fan(crown,2,.111,.12,12,1.22);
  }else if(snag){
    // Jagged crown split lengthwise by lightning. Leave a few intact
    // daughter branches and sharply broken ascending fragments.
    for(let i=0;i<11;i++){
      const a=i*2.4+r(-.51,.51),d=r(.093,.225);
      const start=main[3+Math.floor(i/2)],w=r(.007,.02);
      const knee=move(start,a,.52*d,r(-.044,.072));
      const bend=move(knee,a+.22,.31*d,r(.018,.095));
      const tip=move(bend,a-.17,.35*d,r(.01,.13));
      limb([start,knee,bend,tip],[w,w*.77,w*.42,w*.19],7,true);
      for(let j=0;j<3;j++){
        const q=j?bend:knee,yaw=a+r(-1.2,1.3);
        const node=move(q,yaw,d*.37,r(.02,.085));
        const end=move(node,yaw+.73,d*.33,r(-.051,.04));
        limb([q,node,end],[.0042,.0026,.00052],5,true);
      }
    }
    for(let i=0;i<6;i++){
      const a=i*tau/6;
      limb([move(main[7],a,.005),move(crown,a,.012),move(crown,a,.023,r(.035,.128))],[.011,.006,.001],5,true);
    }
  }else{
    const count=red?11:old?16:13;
    for(let i=0;i<count;i++){
      const f=i/(count-1),a=i*2.4+r(-.47,.47);
      const root=main[4+Math.floor(f*3.7)];
      const size=old?.379:red?.347:silver?.167:.273;
      const radius=size*Math.sqrt(1-.88*f*f)*r(.78,1.11);
      const end=move(crown,a,radius,-(old?.437:red?.284:.475)*(1-f)+r(-.068,.073));
      const knee=move(mix(root,end,.39),a+1.5,r(-.054,.054),r(-.067,.054));
      const arch=move(mix(knee,end,.57),a-1.53,r(-.056,.056),r(-.026,.067));
      const thick=trunk*r(.43,.58)*(1-.41*f);
      limb([root,knee,arch,end],[thick,.73*thick,.41*thick,.108*thick],old?10:6);
      for(let j=-1;j<=1;j++){
        const dir=a+j*r(.83,1.81),anchor=j===-1?knee:arch;
        const tip=j?move(end,dir,r(.28,.62)*size,r(-.078,.091)):end;
        const curl=move(mix(anchor,tip,.58),dir+1.48,.021,r(-.061,.043));
        if(j)limb([anchor,curl,tip],[thick*.49,thick*.3,.0012],old?6:4);
        const len=(silver?.121:red?.166:old?.181:.158)*r(.8,1.11);
        const gain=r(.84,1.13)*(.77+f*.49);
        fan(tip,dir,len,(red?1.5:1.17)*len,old?11:9,gain);
        if(old||silver){
          const from=j?curl:arch;
          const bud=move(from,dir+r(-.85,.82),len*r(.44,.79),r(-.018,.093));
          limb([from,bud],[thick*.22,.0007],4);
          fan(bud,dir,len*.7,len*.75,5,gain*.97);
        }
      }
    }
    fan(crown,.1,.154,.176,12,1.27);
  }
  const woodCount=ix.length;
  for(const {origin,delta,width,tilt,bend,normal,shade} of sprays){
    // The full folded fan and the distant flat fan share their four
    // corners and texture coordinates, keeping the outline in register.
    const a=p.length/3;
    reduced.push(a,a+1,a+5,a+5,a+4,a);
    const forward=delta.clone().normalize();
    const cross=forward.clone().cross(Y).normalize().applyAxisAngle(forward,tilt);
    for(const t of [0,.55,1]){
      const middle=origin.clone().addScaledVector(delta,t).addScaledVector(Y,t===.55?bend:0);
      const level=shade*(.67+.51*t);
      for(const sign of [-1,1]){
        const taper=will&&forward.y<-.8?1-.69*t*t:1;
        const pos=middle.clone().addScaledVector(cross,.5*sign*width*taper);
        const norm=normal.clone().addScaledVector(cross,sign*.41).addScaledVector(forward,(t-.43)*.59);
        const u=(form%2+.015+Number(sign>0)*.97)*.5;
        const v=(Math.floor(form/2)+.015+(1-t)*.97)*.5;
        const index=vertex(pos,norm,u,v,hue[0]*level,hue[1]*level,hue[2]*level,t);
        if(t&&sign===1)quad(index-3,index-2,index,index-1);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  for(const [key,array,length] of [['position',p,3],['normal',n,3],['uv',uv,2],['flex',flex,1],['color',rgb,3]]){
    geometry.setAttribute(key,new T.Float32BufferAttribute(array,length));
  }
  geometry.setIndex(ix);
  if(join){
    geometry.setAttribute('arbJoin',new T.Float32BufferAttribute(join,4));
    geometry.computeTangents();
    geometry.setAttribute('arbTangent',geometry.getAttribute('tangent'));
    geometry.deleteAttribute('tangent');
  }
  function subset(indices){
    const g=new T.BufferGeometry();
    for(const [key,value] of Object.entries(geometry.attributes))g.setAttribute(key,value);
    g.setIndex(indices);
    return g;
  }
  const heartwood=subset(new T.BufferAttribute(geometry.index.array.subarray(0,woodCount),1));
  return [geometry,subset(reduced),heartwood];
}

export function createGrove(scene,land){
  const group=new T.Group();group.name='Landmark trees';scene.add(group);
  const plants=[],species=[];
  let seed=7013;
  for(const [kind,locations] of Object.entries(stands)){
    const shapes=shape(kind,seed+=3989,land.nativeTerrain);
    const family=kind==='scots'?0:kind==='birch'||kind==='maple'?12:6;
    // Reuse the forest shaders, depth passes, distance bands and wind
    // exactly. Keep the landmark silhouette even at island overview scale.
    const materials=[0,1,2].map(level=>{
      const mesh=scene.getObjectByName('Woodland • '+family+' / '+level);
      return {lit:mesh.material,depth:mesh.customDepthMaterial};
    });
    const variation=species.length;
    species.push({name:kind,shapes,materials});
    for(const [x,z,h,yaw,width=1+.094*sin(x*3.8+z)] of locations){
      const y=land.heightAt(x,z);
      const matrix=new T.Matrix4().makeRotationY(yaw)
        .scale(point(h*width,h,h*width)).setPosition(x,y,z);
      const color=new T.Color().setRGB(.93+.19*cos(x*7),.99+.09*sin(z*3),1+.13*cos(x*4));
      const near=Math.fround(h*(6.6+.65*cos(x*1.93+z)));
      plants.push({x,y:y+.5*h,z,variation,matrix,color,near,mid:0});
    }
  }
  return {update:treeInstances(group,species,plants)};
}
