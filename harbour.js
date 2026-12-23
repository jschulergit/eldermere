import * as T from 'three';
import {afterDark,lamps} from './lamps.js';

// The hulls, curved planks, spars, rigging and canvas are in local boat space.
// +X is the bow and the origin is on the waterline amidships.
export function createHarbour(scene,heightAt,timber){
  const {sin,cos,PI,abs,pow,max}=Math, V=T.Vector3;
  const lanternGlass=0xffd07b, wood=0x995b36, tar=0x55352c, rail=0xc58d58, rope=0xb59162,
    iron=0x39363b, brass=0xd3a254, wine=0x9c2826, blue=0x345368;
  let seed=17341;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const oak=timber.clone();
  const dock=lamps(scene);
  // Work in boat space so the spill follows the heel of the hull and
  // never gets written into the stationary street lighting volume.
  const stern=[-7.33,2.205,0];
  const wickPosition='vec3('+stern.join(',')+')';
  const sternGlow=`
    float d2=dot(toWick,toWick);
    float falloff=pow(max(0.,1.-d2/36.),2.)/(1.+.68*d2);
    totalEmissiveRadiance+=diffuseColor.rgb*harbourNight*vec3(1.38,.48,.105)*falloff;`;
  oak.onBeforeCompile=(s,r)=>{
    timber.onBeforeCompile.call(timber,s,r);
    s.uniforms.harbourNight=afterDark;
    s.vertexShader='attribute float lanternGlass;varying float lanternMask;varying vec3 toWick;\n'+s.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nlanternMask=lanternGlass;toWick=position-'+wickPosition+';');
    s.fragmentShader='uniform float harbourNight;varying float lanternMask;varying vec3 toWick;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`
      ${sternGlow}
      totalEmissiveRadiance+=vec3(2.44,.92,.155)*harbourNight*lanternMask;
    `);
  };
  oak.color.setScalar(1.72);oak.side=T.DoubleSide;
  oak.normalScale.set(1.12,1.12);
  // A tightly woven linen normal, wrapped in local sail coordinates so
  // the threads follow the heel and pitch of the hull.
  const weave=new Uint8Array(128*128*4);
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){
    const k=(x+128*y)*4,u=(x+.5)*PI*.25,v=(y+.5)*PI*.25;
    const a=sin(u)*(.21+.11*cos(v*.5)),b=sin(v)*(.21-.11*cos(u*.5));
    weave[k]=128+126*a;weave[k+1]=128+126*b;
    weave[k+2]=128+126*Math.sqrt(1-a*a-b*b);weave[k+3]=255;
  }
  const clothNormal=new T.DataTexture(weave,128,128);
  clothNormal.generateMipmaps=true;clothNormal.wrapS=clothNormal.wrapT=T.RepeatWrapping;
  clothNormal.minFilter=T.LinearMipmapLinearFilter;clothNormal.magFilter=T.LinearFilter;
  clothNormal.repeat.set(5,5);clothNormal.anisotropy=4;clothNormal.needsUpdate=true;
  const canvas=new T.MeshStandardMaterial({vertexColors:true,roughness:.94,side:T.DoubleSide,emissive:0x846344,emissiveIntensity:.48,normalMap:clothNormal});
  canvas.onBeforeCompile=s=>{
    s.uniforms.harbourNight=afterDark;
    s.vertexShader='varying vec3 toWick;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ntoWick=position-'+wickPosition+';');
    s.fragmentShader='uniform float harbourNight;varying vec3 toWick;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`
      ${sternGlow}
    `);
  };
  const foam=new T.MeshBasicMaterial({
    color:0xb8e0d6,transparent:true,depthWrite:false,opacity:.26,
    side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2
  });
  const copies=[], pennants=[];
  let positions=[],colors=[],uvs=[],lanterns=[];
  const palette=new Map();
  const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
  const same=(a,b)=>a[0]===b[0]&&a[1]===b[1]&&a[2]===b[2];
  function surface(c,a,b,d,e,brightness=1){
    if(!palette.has(c))palette.set(c,new T.Color(c).toArray());
    const rgb=palette.get(c);
    // Foredeck and stern boards close to a point at the stems.
    if(e&&same(a,b)){b=d;d=e;e=null;}
    const vertices=e&&!same(d,e)?[a,b,d,d,e,a]:[a,b,d];
    const l=Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])/1.56;
    const w=Math.hypot(b[0]-d[0],b[1]-d[1],b[2]-d[2])/1.56;
    const phase=(a[0]*.374+a[1]*.13+a[2]*.29)%1;
    for(const p of vertices){
      positions.push(...p);
      lanterns.push(c===lanternGlass?1:0);
      const s=p===b||p===d?l:0,t=p===d||p===e?w:0;
      if(l>w)uvs.push(t+phase,s);else uvs.push(s+phase,t);
      colors.push(rgb[0]*brightness,rgb[1]*brightness,rgb[2]*brightness);
    }
  }
  function mesh(group,material,name){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    if(material===oak||material===canvas)geo.setAttribute('lanternGlass',new T.Uint8BufferAttribute(lanterns,1));
    if(material===canvas)for(let i=0;i<positions.length/3;i++){
      uvs[i*2]=positions[i*3];uvs[i*2+1]=positions[i*3+1];
    }
    geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
    geo.computeVertexNormals();
    const m=new T.Mesh(geo,material);
    m.name=name;
    m.castShadow=m.receiveShadow=material!==foam;
    group.add(m);
    positions=[];colors=[];uvs=[];lanterns=[];
    return m;
  }
  // A tapered solid between arbitrary points. Four sides makes sawn timbers.
  function spar(a,b,r,c,n=7,R=r){
    const axis=new V(...b).sub(new V(...a)).normalize();
    const u=new V().crossVectors(axis,abs(axis.y)>.92?new V(1,0,0):new V(0,1,0)).normalize();
    const v=new V().crossVectors(axis,u);
    const ring=(p,rad,i)=>{
      const f=(i+.5)*2*PI/n;
      return new V(...p).addScaledVector(u,cos(f)*rad).addScaledVector(v,sin(f)*rad).toArray();
    };
    for(let j=0;j<n;j++){
      const p=ring(a,r,j),q=ring(a,r,j+1),s=ring(b,R,j),t=ring(b,R,j+1);
      surface(c,p,q,t,s,.83+.17*rand());
      if(n>=6||n===4){surface(c,a,q,p);surface(c,b,s,t);}
    }
  }
  function box(x,y,z,w,h,d,c){
    const A=x-w*.5,B=x+w*.5,C=z-d*.5,D=z+d*.5,F=y-h*.5,G=y+h*.5;
    const a=[A,F,C],b=[A,F,D],p=[B,F,D],q=[B,F,C],s=[A,G,C],t=[A,G,D],u=[B,G,D],v=[B,G,C];
    surface(c,s,t,u,v);surface(c,a,q,p,b,.67);
    surface(c,a,b,t,s,.96); surface(c,q,v,u,p,.95);
    surface(c,b,p,u,t,.9); surface(c,a,s,v,q,.97);
  }
  function cable(a,b,sag=.2,r=.032,c=rope,segments=6){
    let prev=a;
    for(let i=1;i<=segments;i++){
      const f=i/segments,p=mix(a,b,f);
      p[1]-=sag*4*f*(1-f);
      spar(prev,p,r,c,5);
      prev=p;
    }
  }
  function barrel(x,y,z,h){
    const at=t=>[x,y+h*t,z];
    const radius=t=>h*(.308+.065*sin(t*PI));
    for(let j=0;j<8;j++)spar(at(j/8),at((j+1)/8),radius(j/8),wood,24,radius((j+1)/8));
    for(const t of [.08,.31,.67,.89])spar(at(t),at(t+.046),radius(t)+.012,iron,24,radius(t+.046)+.012);
    spar(at(.98),at(1.015),radius(1)+.021,tar,24);
    spar(at(1.015),at(1.017),radius(1)-.012,rail,24);
  }
  function clinker(sail,trim){
    const width=sail?2.21:2.45;
    // Rocker, sheer and beam are independent curves. Each strake overlaps
    // the next by a little so the sides catch alternating light and shadow.
    function sample(x,v,side,out=0){
      const taper=pow(max(0,1-x*x),.78);
      const y=-1.04+v*(2.06+.76*x*x+.33*pow(x,5))+.35*x*x*(1-v);
      const beam=width*taper*pow(sin(v*1.48),.68);
      return [x*(6.19+.98*v),y,side*(beam+out)];
    }
    const n=48,colours=[tar,tar,tar,0x78432d,wood,0xb67343,0x915434,trim,trim];
    for(let i=0;i<n;i++){
      const a=2*i/n-1,b=2*(i+1)/n-1;
      for(const s of [-1,1]){
        for(let j=0;j<9;j++){
          const lo=j/9,hi=(j+1)/9;
          const p=sample(a,lo,s,.033),q=sample(b,lo,s,.033);
          surface(colours[j],p,q,sample(b,hi,s),sample(a,hi,s),.89+.11*rand());
          surface(tar,p,q,sample(b,lo,s),sample(a,lo,s));
        }
        spar(sample(a,1,s),sample(b,1,s),.11,rail,6);
        spar(sample(a,.775,s,.045),sample(b,.775,s,.045),.042,brass,5);
        if(!(i%4))spar(sample(a,.59,s,-.08),sample(a,.994,s,-.067),.074,tar,4);
      }
      const deck=(u,side)=>{
        const p=sample(u,.665,side);
        return [p[0],.32+.28*u*u,p[2]];
      };
      surface(i%2?0xaa7248:0xb98154,deck(a,-1),deck(a,1),deck(b,1),deck(b,-1),.82+.17*rand());
      // Raised foredeck and stern sheets.
      if(a>=.5833||b<=-.5833){
        const flat=(u,s)=>sample(u,.95,s);
        surface(i%2?wood:rail,flat(a,1),flat(a,-1),flat(b,-1),flat(b,1));
        const x=a>=.5833?a:b;
        surface(wood,flat(x,1),flat(x,-1),deck(x,-1),deck(x,1));
      }
    }
    for(const s of [-1,1]){
      spar(sample(s,0,1),[s*7.3,2.01+s*.36,0],.154,tar,4);
      spar([s*7.3,2.01+s*.36,0],[s*7.36,2.18+s*.36,0],.167,brass,8,.12);
    }
    if(sail){
      // Stern rudder and tiller, split cargo hatch and tie-downs.
      spar([-6.56,-.69,0],[-7.43,1.79,0],.14,tar);
      surface(wood,[-6.7,-.65,0],[-7.66,-.81,0],[-7.92,1.01,0],[-7.1,1.13,0]);
      spar([-7.42,1.72,0],[-4.74,1.85,0],.092,wood);
      box(-2.02,.57,0,2.63,.49,2.11,tar);
      for(let i=0;i<8;i++)box(-3.15+i*.32,.85,0,.3,.12,2.23,i%2?wood:rail);
      for(const x of [-2.95,-1.13])box(x,.94,0,.107,.067,2.26,iron);
      barrel(2.66,.37,-.81,1.07);
      barrel(3.14,.37,.28,.89);
      for(const s of [-1,1]){
        for(const x of [-3.76,-1.5,1.48,3.77]){
          const p=sample(x/7.17,1,s);
          spar(p,[p[0],p[1]+.32,p[2]],.08,wood);
        }
      }
    }else{
      for(const x of [-2.8,-.15,2.73])box(x,.87,0,.75,.19,4.68-.156*x*x,rail);
      for(const s of [-1,1]){
        spar([-3.84,1.08,.22*s],[3.24,1.28,s*1.27],.091,wood);
        spar([-4.32,1.08,.15*s],[-3.75,1.08,.22*s],.12,tar);
        surface(rail,[3.08,1.28,s*1.24],[4.78,1.33,s*1.62],[4.81,1.29,s*1.13]);
      }
    }
  }
  function rig(group,trim){
    spar([-7.33,1.82,0],[-7.33,1.98,0],.167,iron,8,.263);
    spar([-7.33,1.98,0],[-7.33,2.43,0],.216,lanternGlass,8,.224);
    // Keep metal between the bright panes even at a close fly-by.
    for(let i=0;i<8;i++){
      const angle=(i+.5)*PI/4;
      const x=cos(angle),z=sin(angle);
      spar([stern[0]+.216*x,1.979,.216*z],[stern[0]+.224*x,2.431,.224*z],.016,iron,5);
    }
    spar([stern[0],2.286,0],[stern[0],2.306,0],.23,brass,8);
    spar([-7.33,2.43,0],[-7.33,2.62,0],.306,iron,8,.059);
    const mast=[.46,10.36,0],peak=[-4.84,13.37,.24],tack=[5.11,2.38,.24],clew=[-6.86,2.77,.46];
    spar([.46,.28,0],mast,.188,wood,10,.096);
    spar([.46,10.3,0],[.46,10.61,0],.14,brass,8,.084);
    spar(mix(peak,tack,-.037),mix(peak,tack,1.036),.112,tar,8,.088);
    spar([-6.9,2.72,.48],[5.17,2.31,.22],.071,wood);
    spar([5.16,1.29,0],[8.79,2.57,0],.128,tar,7,.06);
    cable(mast,[8.71,2.56,0],.135,.03,tar);
    cable(mast,[-6.96,1.69,0],.11,.03,tar);
    cable(mast,peak,.113,.023,rope);
    cable(clew,[-5.5,1.41,-1.05],.08,.033,rope);
    cable(tack,[5.7,1.87,.12],.06,.033,rope);
    for(const s of [-1,1]){
      for(const x of [-1.5,1.48])cable(mast,[x,1.32,2.16*s],.18,.027,tar);
    }
    for(let j=0;j<6;j++)spar([.46,7.21+.069*j,-.017],[.46,7.25+.069*j,-.017],.22,rope,8);
    mesh(group,oak,'Clinker hull and rigging');
    // A cut lateen sail with a bellying centre, hem bands and sewn gores.
    const steps=24,rows=16;
    function cloth(i,j){
      const u=i/steps,v=j/rows;
      const p=mix(mix(clew,tack,u),peak,v);
      p[2]+=1.76*(1-v)**.79*sin(PI*v)**.6*sin(PI*u)**.69+.048*sin(PI*i/2)*(1-v);
      p[1]-=.25*(1-v)*sin(PI*u);
      return p;
    }
    for(let j=0;j<rows;j++)for(let i=0;i<steps;i++){
      const shade=(!i||i===steps-1||!j)?0xce9e62:(i%2?0xffedc1:0xffe2ac);
      const a=cloth(i,j),b=cloth(i+1,j),c=cloth(i+1,j+1),d=cloth(i,j+1);
      surface(shade,a,b,c,j<rows-1?d:null);
      if(i%2===0&&j<rows-1)surface(0xe0b97f,[a[0],a[1],a[2]+.008],[a[0]+.02,a[1],a[2]+.008],[d[0]+.02,d[1],d[2]+.008],[d[0],d[1],d[2]+.008]);
    }
    mesh(group,canvas,'Lateen sail');
    // Short fork-tailed pennant on the mast truck.
    for(let j=0;j<12;j++){
      const u=j/12,v=(j+1)/12;
      const p=(f,k)=>[.46-2.75*f+.44*(k===1?1:0)*f**8,10.23-k*.41-.21*f,0];
      for(let k=0;k<2;k++)surface(j===1?brass:trim,p(u,k),p(v,k),p(v,k+1),p(u,k+1));
    }
    const clothFlag=mesh(group,canvas,'Harbour pennant').geometry;
    pennants.push({clothFlag,base:clothFlag.attributes.position.array.slice()});
  }
  function boat(x,z,scale,yaw,trim,sail,phase){
    const group=new T.Group();group.name=sail?'Lateen boat':'Fishing dory';
    group.scale.setScalar(scale);scene.add(group);
    clinker(sail,trim);
    let glow;
    if(sail){
      rig(group,trim);
      const local=lamps(group);
      local.halo(stern,5.8*scale);
      glow=local.finish();
    }
    else mesh(group,oak,'Clinker dory and sculls');
    // Broken lines of foam at the waterline. Keep these level as the hull rolls.
    for(const s of [-1,1])for(let i=0;i<36;i++){
      const a=2*i/36-1,b=a+.013+rand()*.04;
      const shape=(u,d)=>[u*6.89,.021,s*((sail?1.92:2.06)*pow(max(0,1-u*u),.78)+d)];
      const w=.064+.18*rand();
      surface(0xffffff,shape(a,0),shape(a,w*.2),shape(b,w),shape(b,0));
    }
    const ripple=mesh(scene,foam,'Ripple');
    ripple.scale.setScalar(scale);
    copies.push({group,ripple,x,z,yaw,sail,phase,glow});
  }
  boat(23,119,1.16,-2.56,wine,true,0);
  boat(-91,-380,1.18,-2.29,blue,true,2.34);
  boat(-6.65,90,.465,PI*.5,blue,false,4.19);

  // The raised approach crosses the crest of the riverbank. A sloping timber
  // gangway reaches a level floating stage on the deep side of the shallows.
  const deck=x=>x< -40?5.12+.067*(x+52):x< -23?5.924-(x+40)*4.6/17:1.324;
  const boards=[0x926043,0xac7753,0xbb875d,0x9a6846,0xa4704b];
  const plank=()=>boards[Math.floor(rand()*boards.length)];
  for(let i=0;i<80;i++){
    const x=-52+.25+i*.5;
    box(x,deck(x)-.092,89,.486,.19,3.42+rand()*.12,plank());
  }
  for(let j=0;j<32;j++)box(-10.23,1.228,81.25+j*.5,3.56+rand()*.08,.192,.486,plank());
  function piling(x,z,Y,high){
    const y=heightAt(x,z)-.42;
    spar([x,y,z],[x,Y+high,z],.22,tar,18,.202);
    spar([x,Y+high-.23,z],[x,Y+high-.12,z],.221,iron,18);
    spar([x,Y+high,z],[x,Y+high+.02,z],.201,rail,18);
    for(let i=0;i<3;i++)spar([x,Y+.18+.057*i,z],[x,Y+.23+.057*i,z],.225,rope,18);
  }
  for(const s of [-1,1]){
    const z=89+1.64*s;
    let prev=null;
    for(const x of [-51.4,-47.5,-43.5,-40,-35.75,-31.5,-27.25,-23,-19.5,-16,-12.5]){
      const y=deck(x);
      piling(x,z,y,x< -22?.99:.61);
      if(prev){
        const [X,Y]=prev;
        spar([X,Y-.29,z],[x,y-.29,z],.21,wood,4);
        if(x<=-23)cable([X,Y+.77,z],[x,y+.77,z],.2,.05,rope);
        if(x> -31.5){
          spar([X,Y-.45,z],[x,y-1.61,z],.127,tar,4);
          spar([x,y-.45,z],[X,Y-1.61,z],.127,tar,4);
        }
      }
      prev=[x,y];
    }
  }
  for(const x of [-11.79,-8.66]){
    spar([x,1.044,81],[x,1.044,97],.19,tar,4);
    for(const z of [81.33,85.1,93.03,96.71])piling(x,z,1.32,.59);
  }
  for(const s of [-1,1])cable([-8.66,1.67,89.065+s*3.965],[-6.65,.78,90+s*3.19],.23,.033,rope);
  for(const [x,z,h] of [[-10.8,82.54,1.28],[-9.7,82.45,1.17],[-10.4,83.62,1.05],[-16.8,90.03,1.16],[-17.86,90.01,.99]]){
    barrel(x,1.324,z,h);
  }
  for(const [x,z,size] of [[-10.93,95.67,1.18],[-9.66,95.48,1.03],[-10.91,94.37,.88]]){
    box(x,1.33+size*.5,z,size,size,size,wood);
    for(const s of [-1,1]){
      for(const h of [1.39,1.27+size])box(x,h,z+s*.5*size,size+.09,.091,.104,rail);
      spar([x-.49*size,1.43,z+s*.507*size],[x+.49*size,1.23+size,z+s*.507*size],.087,rail,4);
    }
  }
  for(const [x,z] of [[-39.94,87.36],[-23,90.64],[-11.79,81.33],[-11.79,96.71]]){
    const y=deck(x);
    dock.source([x,y+2.64,z],4.9,8.1,6.75);
    spar([x,y,z],[x,y+2.3,z],.156,tar);
    spar([x,y+2.25,z],[x,y+2.43,z],.147,iron,12,.31);
    spar([x,y+2.43,z],[x,y+2.88,z],.22,lanternGlass,6,.25);
    for(let i=0;i<6;i++){
      const a=PI*(i+.5)/3;
      spar([x+.225*cos(a),y+2.4,z+.225*sin(a)],[x+.257*cos(a),y+2.91,z+.257*sin(a)],.0235,iron);
    }
    spar([x,y+2.63,z],[x,y+2.655,z],.25,iron,12);
    spar([x,y+2.88,z],[x,y+3.18,z],.35,iron,8,.052);
    spar([x,y+3.17,z],[x,y+3.26,z],.066,brass,10,.04);
  }
  mesh(scene,oak,'Landing stage');
  const dockUpdate=dock.finish();
  function update(timeSeconds,night=0){
    dockUpdate(timeSeconds,night);
    canvas.emissiveIntensity=T.MathUtils.lerp(.48,.035,night);
    foam.opacity=T.MathUtils.lerp(.26,.058,night);
    for(const {group,ripple,x,z,yaw,sail,phase,glow} of copies){
      glow?.(timeSeconds,night);
      const t=timeSeconds+phase;
      const drift=sail?1.68:.069;
      group.position.set(x+drift*cos(.194*t),.053*sin(t*1.72),z+drift*sin(.157*t));
      group.rotation.set(.043*sin(1.34*t)+.018*cos(t),yaw+.058*sin(.42*t),.015*sin(1.11*t),'YXZ');
      ripple.position.set(group.position.x,0,group.position.z);
      ripple.rotation.y=group.rotation.y;
    }
    for(const {clothFlag,base} of pennants){
      const attr=clothFlag.attributes.position;
      for(let i=0;i<attr.count;i++){
        const f=(.46-base[3*i])/2.75;
        attr.setZ(i,.22*f*sin(8.42*f-timeSeconds*3.8+base[3*i+1]));
      }
      attr.needsUpdate=true;
      clothFlag.computeVertexNormals();
    }
  }
  update(0);
  return {update};
}
