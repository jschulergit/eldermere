import * as T from 'three';
import {lightField} from './lamps.js';

const {PI,sin,cos,hypot}=Math,tau=2*PI;
const flax=0xe4d5b6,boot=0x402a21,leather=0x70402b,brass=0xc48d44;
const dyes=[0x356577,0x934530,0x556940,0x75516a,0x487468,0x9b7239];
const guild={fish:0x2f686e,iron:0x863d31,wool:0x653d61,timber:0x3d5943,
  wine:0x873342,grain:0xaf6a33,guild:0x315284};

// One skeletal batch per occupied square. Each actor is drawn in order so a
// shorter index range leaves just the late travellers at night.
function company(town,material){
  const pos=[],colors=[],bones=[],skin=[],weight=[],indices=[],actors=[];
  const shade=new T.Color();
  let seed=town.seed>>>0;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pick=a=>a[Math.floor(rnd()*a.length)];
  function joint(parent,x,y,z){
    const b=new T.Bone(),id=bones.length;
    if(parent){
      b.position.set(x-parent.x,y-parent.y,z-parent.z);
      parent.b.add(b);
    }else b.position.set(x,y,z);
    bones.push(b);
    return {id,b,x,y,z};
  }
  function v(part,x,y,z,col,tone=1){
    pos.push(x,y,z);
    shade.setHex(col).multiplyScalar(tone);
    colors.push(shade.r,shade.g,shade.b);
    skin.push(part.id,0,0,0);weight.push(1,0,0,0);
    return pos.length/3-1;
  }
  // Elliptical clothing and body contours. Adjacent rings can attach to
  // different joints so elbows and knees share continuous edges as they bend.
  function form(bone,col,rows,n=10,fold=0){
    let prev;
    for(const [y,w,h,z=0,x=0,b=bone] of rows){
      const start=pos.length/3;
      for(let j=0;j<n;j++){
        const a=tau*j/n,d=j%2?1:1-fold;
        const dx=d*w*sin(a),hem=typeof b==='function';
        v(hem?bone:b,x+dx,y,z+d*h*cos(a),col,.77+.23*d);
        if(hem){
          const [thigh,blend]=b(dx),i=skin.length-4;
          skin[i+1]=thigh.id;weight[i]=1-blend;weight[i+1]=blend;
        }
        if(prev===undefined)continue;
        const k=(j+1)%n;
        indices.push(prev+j,prev+k,start+k,prev+j,start+k,start+j);
      }
      prev=start;
    }
  }
  function bead(b,c,x,y,z,w,h,d,n=7){
    form(b,c,[[y-h,.0003,.0003,z,x],[y-h*.56,.84*w,.84*d,z,x],
      [y+h*.19,w,d,z,x],[y+h*.8,.57*w,.57*d,z,x],[y+h,.0003,.0003,z,x]],n);
  }
  function patch(b,col,...points){
    const j=pos.length/3;
    for(const p of points)v(b,...p,col);
    indices.push(j,j+1,j+2);
    if(points.length===4)indices.push(j,j+2,j+3);
  }
  function person(role,x,z,yaw){
    const woman=role==='baker'||role==='buyer',porter=role==='porter';
    const walker=porter||role==='carter',fine=role==='merchant';
    const coat=fine?guild[town.theme]||dyes[0]:pick(dyes);
    const trim=woman?flax:fine?brass:pick([0xb58747,0xbfb7a0,0x916046]);
    const skinTint=pick([0xc48760,0xb47755,0xd69973,0xa46646,0xd79f79]);
    const hair=pick([0x583a27,0x332821,0x6a4129,0x935a31,0x403128]);
    const hose=pick([0x403c35,0x48434b,0x574135,0x4c403d]);
    const root=joint(null,0,0,0),hips=joint(root,0,.936,0);
    const chest=joint(hips,0,1.071,0),head=joint(chest,0,1.478,0);
    const limbs=[],thighs=[];
    for(const s of [-1,1]){
      const leg=.096*s,arm=.195*s;
      const thigh=joint(hips,leg,.936,0),knee=joint(thigh,leg,.509,0),foot=joint(knee,leg,.082,0);
      const shoulder=joint(chest,arm,1.407,0),elbow=joint(shoulder,arm,1.115,0);
      thighs.push(thigh);
      limbs.push({s,thigh:thigh.b,knee:knee.b,foot:foot.b,arm:shoulder.b,elbow:elbow.b});
      form(knee,hose,[[.224,.057,.063,0,leg],[.374,.067,.078,-.012,leg],
        [.501,.057,.065,.006,leg],[.567,.073,.079,0,leg,thigh],
        [.742,.081,.086,0,leg,thigh],[.806,.064,.059,0,leg,thigh],[.913,.035,.046,0,leg,thigh]],8);
      form(knee,boot,[[.072,.064,.071,-.004,leg,foot],[.151,.06,.062,0,leg],
        [.248,.065,.074,0,leg],[.302,.081,.085,0,leg],[.311,.055,.062,0,leg]],9);
      form(knee,leather,[[.26,.077,.085,0,leg],[.301,.084,.088,0,leg]],9);
      form(foot,boot,[[.004,.069,.137,.061,leg],[.047,.074,.14,.064,leg],
        [.078,.069,.129,.058,leg],[.114,.056,.071,0,leg]],10);
      // The sleeve cap rolls into the shoulder. Fitted cuffs meet a palm
      // with a curled thumb on the inner side.
      form(elbow,coat,[[.877,.044,.043,0,arm],[.968,.062,.066,0,arm],
        [1.095,.073,.075,-.008,arm],[1.16,.069,.071,-.007,arm,shoulder],
        [1.33,.083,.09,0,arm,shoulder],[1.413,.069,.077,0,arm,shoulder],
        [1.452,.022,.036,0,arm*.84,shoulder]],9);
      form(elbow,trim,[[.856,.042,.042,0,arm],[.891,.052,.053,0,arm]],9);
      form(elbow,skinTint,[[.734,.018,.025,0,arm],[.759,.032,.046,.002,arm],
        [.815,.035,.05,0,arm],[.858,.033,.034,0,arm],[.877,.037,.039,0,arm]],7);
      bead(elbow,skinTint,arm-s*.022,.805,.042,.019,.038,.021,5);
    }
    // Pleated skirts, a fitted bodice, contrasting hems and belted purses.
    const hem=woman?.132:fine?.549:.741,flare=woman?.326:fine?.232:.243;
    const depth=woman?.287:fine?.205:.207;
    // Let either thigh draw the fabric forward. The centre seam stays
    // with the pelvis so the two sides of a stride never split the hem.
    const follow=walker?x=>[thighs[x>0?1:0],Math.min(.45,5*Math.abs(x))]:hips;
    form(hips,coat,[[hem,flare,depth,0,0,follow],[hem+.062,flare*.99,depth*.99,0,0,follow],
      [.886,.209,.165],[1.066,.164,.125],[1.156,.16,.116,0,0,chest],
      [1.304,.194,.141,.009,0,chest],[1.398,.212,.12,0,0,chest],
      [1.445,.158,.087,0,0,chest],[1.477,.078,.081,0,0,chest]],18,.074);
    form(hips,trim,[[hem,.006+flare,.006+depth,0,0,follow],[hem+.031,.004+flare,.004+depth,0,0,follow]],18,.07);
    if(woman){
      for(let i=-3;i<3;i++){
        const point=(j,low)=>{
          const a=j*.331,r=(low?.343:.185)*(j%2?.968:1);
          return [sin(a)*r,low?.245:1.046,cos(a)*r*.866];
        };
        patch(hips,role==='buyer'?0x98745b:flax,point(i,true),point(i+1,true),point(i+1,false),point(i,false));
      }
    }
    form(hips,boot,[[1.017,.182,.145],[1.083,.175,.136]],14);
    patch(hips,brass,[-.036,1.028,.15],[.036,1.028,.15],[.036,1.073,.145],[-.036,1.073,.145]);
    bead(hips,leather,-.162,.981,.102,.069,.083,.043);
    form(hips,boot,[[1.002,.073,.042,.102,-.163],[1.024,.067,.039,.102,-.163]],7);
    // Folded cloak collar, brooch and shirt.
    form(chest,skinTint,[[1.43,.059,.061,.012],[1.568,.067,.066,.015]],9);
    form(chest,fine?0x54302d:woman?flax:0x544c3e,[[1.31,.213,.157],[1.394,.225,.146],
      [1.478,.112,.113],[1.482,.063,.074]],14);
    form(chest,trim,[[1.31,.219,.159],[1.326,.219,.158]],14);
    bead(chest,brass,.019,1.387,.15,.023,.022,.008);
    if(!woman&&!porter){
      form(chest,fine?0x58332e:0x524736,[[.81,.228,.048,-.175],[1.143,.218,.056,-.141],
        [1.315,.207,.073,-.129],[1.425,.148,.045,-.075]],14,.12);
    }
    // Features are scaled to a 23 cm head. The hood or cap covers the crown.
    form(head,skinTint,[[1.493,.038,.056,.043],[1.515,.064,.086,.026],
      [1.569,.083,.102,.014],[1.623,.084,.095,.01],[1.688,.074,.092,.004],
      [1.721,.024,.045]],14);
    for(const s of [-1,1]){
      bead(head,skinTint,.082*s,1.577,.009,.017,.028,.015,5);
      bead(head,0x392a21,.034*s,1.598,.106,.011,.0045,.005,6);
      patch(head,hair,[.016*s,1.611,.109],[.057*s,1.616,.092],
        [.053*s,1.623,.093],[.013*s,1.619,.109]);
    }
    patch(head,skinTint,[-.016,1.565,.113],[0,1.563,.139],[0,1.611,.108]);
    patch(head,skinTint,[0,1.563,.139],[.016,1.565,.113],[0,1.611,.108]);
    bead(head,0x874d39,0,1.541,.114,.021,.004,.004,6);
    bead(head,hair,0,1.621,-.036,.092,.115,.082,10);
    if(fine||role==='carter'){
      form(head,hair,[[1.458,.021,.03,.067],[1.5,.065,.08,.041],
        [1.527,.077,.096,.024],[1.537,.071,.095,.02]],12);
      for(const s of [-1,1])bead(head,hair,.024*s,1.551,.111,.028,.012,.014);
    }
    if(woman){
      bead(head,flax,0,1.632,-.046,.108,.123,.095,12);
      form(head,hair,[[1.633,.089,.098,.011],[1.664,.094,.108,.008]],14);
      form(head,flax,[[1.642,.102,.109,.004],[1.687,.105,.109],
        [1.735,.071,.081],[1.748,.009,.022]],12);
      form(head,0xc5b698,[[1.658,.108,.118,.003],[1.678,.108,.115,.002]],12);
      patch(head,flax,[-.122,1.423,-.088],[.143,1.423,-.086],
        [.081,1.655,-.108],[-.081,1.655,-.109]);
    }else if(porter){
      form(head,hair,[[1.637,.088,.103,.013],[1.654,.088,.106,.011]],14);
      form(head,0xb08949,[[1.639,.107,.115],[1.649,.182,.198],
        [1.654,.183,.198],[1.674,.104,.109],[1.752,.084,.1],[1.766,.008,.011]],14);
      form(head,boot,[[1.675,.107,.114],[1.702,.104,.11]],14);
    }else{
      const wool=fine?coat:pick(dyes);
      form(head,wool,[[1.634,.096,.113],[1.652,.108,.123],[1.689,.137,.142,-.013,-.012],
        [1.739,.117,.124,-.024,-.028],[1.765,.051,.072,-.026,-.037],[1.767,.003,.004,-.038,-.038]],14);
      form(head,trim,[[1.639,.104,.122],[1.661,.117,.128]],14);
    }
    if(porter||role==='baker'){
      // A carried woven pannier. Both hands meet the rim.
      form(chest,0xb67b3d,[[.884,.16,.124,.381],[.934,.203,.165,.381],
        [1.079,.227,.174,.381],[1.092,.22,.168,.381],[1.064,.005,.006,.381]],14);
      for(const y of [.954,.998,1.042,1.078]){
        const r=.211+.16*(y-.954);
        form(chest,y>1.06?0xd5a15e:0x865934,[[y,r,.752*r,.381],[y+.014,r+.004,.759*r,.381]],14);
      }
      for(let j=0;j<9;j++){
        const a=j*2.4,r=.049*Math.sqrt(j);
        bead(chest,pick([0x9d3020,0xb34225,0xdba447,0x8a9337]),r*sin(a),1.099+.005*(9-j),.381+.76*r*cos(a),.043,.047,.044,6);
      }
    }
    actors.push({role,walker,limbs,root:root.b,hips:hips.b,chest:chest.b,head:head.b,
      x,z,yaw,size:(woman?.921:.972)+.082*rnd(),phase:tau*rnd(),speed:.937+.233*rnd(),end:indices.length});
  }
  const small=town.size==='small',offset=small?5.25:6.56;
  person('porter',0,0,0);
  person('carter',0,0,0);
  person('merchant',offset,-.76,-.15);
  person('buyer',offset-.18,.74,PI-.12);
  person('baker',-1.86,offset+.48,-1.31);
  if(!small)person('smith',1.88,offset-.34,1.277);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(skin,4));
  g.setAttribute('skinWeight',new T.Float32BufferAttribute(weight,4));
  g.setIndex(indices);g.computeVertexNormals();
  const mesh=new T.SkinnedMesh(g,material);
  mesh.name=town.name+' · Townsfolk';
  for(const a of actors)mesh.add(a.root);
  mesh.bind(new T.Skeleton(bones));
  mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),small?8.5:11);
  mesh.position.set(town.x,town.y,town.z);
  mesh.rotation.y=town.yaw||0;
  mesh.receiveShadow=true;
  return {mesh,actors,small};
}

// Constant-speed out-and-back paths joined by two half circles. Both paths
// stay in the paved lanes away from the well, stalls and south approach.
function walk(a,t,small){
  const r=1.03,straight=small?1.37:3.88;
  const turn=PI*r,period=2*(turn+straight),distance=t*a.speed;
  const u=(distance+period*a.phase/tau)%period;
  const near=4.02+r,far=near+straight;
  let x,z,angle;
  if(u<straight){x=near+u;z=-r;angle=0;}
  else if(u<straight+turn){
    angle=(u-straight)/r;x=far+r*sin(angle);z=-r*cos(angle);
  }else if(u<2*straight+turn){
    x=far-(u-straight-turn);z=r;angle=PI;
  }else{
    angle=PI+(u-2*straight-turn)/r;x=near+r*sin(angle);z=-r*cos(angle);
  }
  if(a.role==='carter'){
    a.root.position.set(-x,0,z);a.root.rotation.y=angle-PI/2;
  }else{
    a.root.position.set(z,0,-x);a.root.rotation.y=PI-angle;
  }
  return (distance/(1.17*a.size)+a.phase/tau)%1;
}

function pose(a,t,small){
  const {walker,role,root,hips,head,chest}=a;
  const carrying=role==='porter'||role==='baker',speaking=role==='merchant'||role==='smith';
  const cycle=walker?walk(a,t,small):0,beat=cycle*tau;
  const wave=t*1.79+a.phase,breath=sin(wave),nod=sin(.67*wave);
  if(!walker){root.position.set(a.x,0,a.z);root.rotation.y=a.yaw;}
  root.scale.setScalar(a.size);
  hips.position.y=.936-(walker?.024+.033*cos(2*beat):.005);
  hips.position.x=walker?.021*sin(beat):.013*nod;
  const rhythm=cos(beat);
  chest.rotation.y=walker?.069*rhythm:.064*nod;
  chest.rotation.x=(carrying?.054:.009)+.014*breath;
  head.rotation.x=.034+.03*sin(wave*1.91)+.026*nod;
  head.rotation.y=.18*sin(wave*.57)-chest.rotation.y*.62;
  for(const {s,thigh,knee,foot,arm,elbow} of a.limbs){
    // Hold each sole stationary on the support stroke. Solve the two
    // equal-length leg segments for the ankle as it swings through.
    const phase=(cycle+(s>0?.5:0))%1,stance=.525;
    const swing=Math.max(0,(phase-stance)/(1-stance));
    const radius=1.17*stance*.5;
    const reach=walker?phase<stance?radius-1.17*phase:-radius*cos(PI*swing):s*.049;
    const lift=walker?.138*sin(PI*swing):0;
    const drop=hips.position.y-.082-lift;
    const bend=Math.acos(Math.min(1,hypot(reach,drop)/.854));
    thigh.rotation.x=-Math.atan2(reach,drop)-bend;
    knee.rotation.x=2*bend;
    foot.rotation.x=-thigh.rotation.x-knee.rotation.x+.254*sin(tau*swing);
    arm.rotation.z=s*(carrying?.086:.141+.042*nod);
    if(carrying){
      arm.rotation.x=-.208;
      elbow.rotation.x=-1.222;
    }else if(walker){
      arm.rotation.x=-s*.348*rhythm+.037;
      elbow.rotation.x=-.248+.126*s*sin(beat);
    }else if(speaking&&s>0){
      arm.rotation.x=-.18-.144*breath;arm.rotation.z=.26+.157*nod;
      elbow.rotation.x=-1.036+.31*sin(wave*1.3);
    }else{
      arm.rotation.x=.081+.036*breath;
      elbow.rotation.x=-.27-.062*nod;
    }
  }
}

export function townsfolk(scene,towns){
  const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.91});
  lightField(material);
  const squares=towns.map(town=>({town,crew:null})),idle=new Set();
  return {update(camera,clock,night){
    const p=camera.position;
    for(const entry of squares){
      const {town}=entry;
      const d2=(p.x-town.x)**2+(p.y-town.y)**2+(p.z-town.z)**2;
      if(d2>136*136){
        if(entry.crew){
          entry.crew.mesh.visible=false;
          idle.add(entry);
        }
        continue;
      }
      idle.delete(entry);
      if(!entry.crew){
        entry.crew=company(town,material);
        scene.add(entry.crew.mesh);
      }
      const {actors,mesh,small}=entry.crew;
      mesh.visible=true;
      mesh.castShadow=d2<89*89;
      const count=Math.max(2,actors.length-Math.floor(night*(actors.length-1.7)));
      mesh.geometry.setDrawRange(0,actors[count-1].end);
      for(let i=0;i<count;i++)pose(actors[i],clock,small);
    }
    // Keep the last two squares warm for a return flight. A rebuilt crew
    // uses the same town seed and absolute clock, including walking phases.
    while(idle.size>2){
      const entry=idle.values().next().value,{mesh}=entry.crew;
      idle.delete(entry);
      mesh.removeFromParent();
      mesh.skeleton.dispose();mesh.geometry.dispose();
      entry.crew=null;
    }
  }};
}
