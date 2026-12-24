import * as THREE from 'three';
import {afterDark} from './lamps.js';

// Three heraldic textiles share one atlas. Both the field and the goldwork
// follow the contours of the hanging, including its tapered point.
function embroidery(){
  const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=1536;
  const c=canvas.getContext('2d'),tau=Math.PI*2;
  const dot=(x,y,r,col)=>{c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,tau);c.fill()};
  const stroke=(col,w)=>{c.strokeStyle=col;c.lineWidth=w;c.stroke()};
  const diamond=(x,y,r,col)=>{
    c.beginPath();c.moveTo(x-r,y);c.lineTo(x,y-r*1.4);c.lineTo(x+r,y);c.lineTo(x,y+r*1.4);
    c.closePath();c.fillStyle=col;c.fill();
  };
  for(const [x,w,col] of [[0,1024,'#203f5a'],[1024,640,'#a32337'],[1664,384,'#253d57']]){
    c.save();c.translate(x,0);
    c.beginPath();c.rect(0,0,w,1536);c.clip();
    c.fillStyle=col;c.fillRect(0,0,w,1536);
    c.lineJoin='round';
    const step=w*.147;
    for(let y=0;y<1800;y+=step)for(let a=-1;a<8;a++){
      const X=(a+(Math.round(y/step)%2)*.5)*step;
      c.beginPath();
      c.moveTo(X,y-step);
      c.bezierCurveTo(X+step*.1,y-step*.49,X+step*.39,y-step*.35,X+step*.5,y);
      c.bezierCurveTo(X+step*.45,y+step*.42,X+step*.09,y+step*.63,X,y+step);
      stroke('rgba(235,201,125,.19)',w*.005);
      c.beginPath();c.arc(X,y,step*.24,0,tau);stroke('rgba(255,239,178,.095)',w*.01);
      diamond(X,y,step*.13,'rgba(255,222,137,.23)');
    }
    const gold=c.createLinearGradient(0,0,w,1050);
    for(const [k,col] of [[0,'#ad7433'],[.22,'#ffdd8c'],[.49,'#cb9241'],[.69,'#fbd988'],[1,'#b07732']])gold.addColorStop(k,col);
    for(const f of [.024,.049,.11]){
      const b=w*f;
      c.beginPath();c.rect(b,b,w-2*b,1536-2*b);
      stroke(gold,f===.049?w*.024:w*.009);
    }
    for(const s of [.082,.918])for(let y=w*.105;y<1520;y+=w*.064)diamond(w*s,y,w*.018,gold);
    for(let j=0;j<2;j++)for(let i=2;i<=8;i++)diamond(w*i*.1,j?1536-.083*w:.083*w,w*.018,gold);
    c.translate(w*.5,715);
    const r=w*.368;
    for(const f of [.68,.77,.9,1]){
      c.beginPath();c.arc(0,0,r*f,0,tau);stroke(gold,f===.9?.03*r:.014*r);
    }
    for(let j=0;j<64;j++){
      c.rotate(tau/64);
      dot(0,.84*r,r*.014,gold);
      if(j%2)continue;
      const m=j%8===0?1.19:j%4===0?.85:.67;
      c.beginPath();c.moveTo(-.062*r,-.259*r);
      c.quadraticCurveTo(-.139*r,-.42*r,0,-r*m);
      c.quadraticCurveTo(.036*r,-.43*r,.08*r,-.259*r);
      c.closePath();c.fillStyle=gold;c.fill();
      stroke('#875427',r*.006);
    }
    dot(0,0,r*.36,gold);dot(0,0,r*.288,col);dot(0,0,r*.229,gold);
    for(let j=0;j<12;j++){c.rotate(tau/12);dot(0,r*.319,r*.015,'#ffedb0')}
    c.restore();
  }
  const img=c.getImageData(0,0,2048,1536),p=img.data;
  for(let i=0;i<p.length;i+=4){
    const x=i/4%2048,y=Math.floor(i/8192),v=(((x+2*y)%4)-1.5)*7+Math.sin(x*.18+y*.029)*3;
    p[i]+=v;p[i+1]+=v;p[i+2]+=v;
  }
  c.putImageData(img,0,0);
  const tex=new THREE.CanvasTexture(canvas);
  tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=8;
  return tex;
}

// The hall's local origin is the middle of the keep at (-135, 51, -108).
// The entry, clerestories and two rows of side windows are through-openings.
export function greatHall({scene,world,materials,pitch,place,box,beam,panel,round,lancet,face,shade,flush,finial}){
  const {PI,sin,cos,abs}=Math, tau=PI*2;
  const stone=0xd5c8ad, trim=0xf0dfbc, grey=0x958875, dark=0x36292a,
        oak=0x8b5030, walnut=0x5f3425, iron=0x3f3533, gold=0xffbf5e, red=0x9d2639,
        garnet=0x761421, navy=0x203c57, wine=0x460f22, pearl=0xffe7b5, wax=0xffe5b3;
  const sides=[-1,1],flames=[];
  materials.hanging=new THREE.MeshStandardMaterial({map:embroidery(),vertexColors:true,roughness:.87,side:THREE.DoubleSide});
  pitch.hanging=1;

  // The probes and occlusion volumes are fixed to this room. Evaluate them
  // only on the interior surfaces, without adding lights to the outdoor scene.
  function localLighting(mat,key){
    if(mat.transparent)return mat;
    if(key==='glow'){
      const lit=mat.clone();lit.emissive.setHex(0xffb756);lit.emissiveIntensity=4.8;
      return lit;
    }
    const clone=mat.clone();
    clone.userData.royalHall=true;
    const source=mat.onBeforeCompile;
    clone.onBeforeCompile=shader=>{
      source.call(mat,shader);
      shader.uniforms.hallNight=afterDark;
      shader.fragmentShader='uniform float hallNight;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <common>',`#include <common>
          float lightPool(vec3 p,vec3 n,vec3 source,float falloff){
            vec3 v=source-p;
            float r=dot(v,v);
            return (.095+.905*max(0.,dot(n,v*inversesqrt(r+.004))))/(1.+falloff*r);
          }`)
        .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
          vec3 room=(vec4(-vViewPosition,0.)*viewMatrix).xyz+cameraPosition-vec3(-135.,51.,-108.);
          if(abs(room.x)<8.65&&room.z>-4.21&&room.z<9.12){
            vec3 N=normalize((vec4(normal,0.)*viewMatrix).xyz);
            vec3 p=room; p.x=abs(p.x); N.x*=sign(room.x);
            float margins=min(8.25-p.x,min(p.z+3.95,8.8-p.z));
            float nearFloor=max(0.,p.y-(room.z<-.8?.74:.2));
            float corners=mix(.23,1.,smoothstep(.08,1.66,margins+.51*nearFloor));
            float ceiling=1.-.66*smoothstep(6.45,9.42,p.y);
            float low=.47+.53*smoothstep(.01,.87,nearFloor+max(0.,N.y)*1.4);
            float archShade=.66+.34*smoothstep(.07,1.7,8.2-p.x);
            float contact=1.-.62*exp(-1.54*pow(length((p.xz-vec2(2.21,-2.23))*vec2(1.8,1.49)),2.))*(1.-smoothstep(.05,.45,nearFloor));
            if(p.z< -3.84 && p.y<8.97)contact*=.49+.51*smoothstep(.09,.47,min(abs(p.x-3.89)-.94,p.x-2.11));
            float occlusion=corners*low*ceiling*archShade*contact;
            reflectedLight.indirectDiffuse*=.57*occlusion;
            vec3 light=vec3(1.,.58,.26)*.91*lightPool(p,N,vec3(0.,5.24,3.),.091);
            light+=vec3(1.,.43,.14)*1.78*lightPool(p,N,vec3(2.2,2.91,-2.3),.66);
            light+=vec3(1.,.46,.18)*.71*lightPool(p,N,vec3(4.15,1.83,3.6),.91);
            light+=vec3(1.,.51,.24)*.57*lightPool(p,N,vec3(5.46,3.6,1.02),.47);
            light*=1.+.39*hallNight;
            light+=vec3(.57,.79,1.)*.74*(1.-.73*hallNight)*lightPool(p,N,vec3(8.12,4.8,2.73),.11);
            light+=vec3(.85,.91,1.)*.43*(1.-.79*hallNight)*lightPool(p,N,vec3(0.,5.45,8.81),.079);
            vec3 H=normalize(normalize(vec3(2.21,2.91,-2.3)-p)+normalize(vec3(0.,2.,8.)-p));
            vec3 metalGlint=vec3(1.,.76,.37)*pow(max(0.,dot(H,N)),36.)*(.014+.17*metalness);
            reflectedLight.directDiffuse+=(diffuseColor.rgb*light+metalGlint)*occlusion;
          }`);
    };
    clone.customProgramCacheKey=()=>key+'-hall-lights';
    return clone;
  }
  function ribbon(x,y,z,w,h,c=gold){panel('solid',c,x,y,z,w,h)}
  function skirting(x,y,z,w,d,h,c){box('stone',c,x,y,z,w,h,d,.65,1)}
  function arch(x,y,z,r,h,d,edge=.19,open=true){
    const stem=h-r*1.22,a=z-d*.5,b=z+d*.5;
    // Two arced runs meet at a point. Blocks extend through the full reveal.
    for(const s of sides){
      const curve=(f,R,Z)=>[x+s*R*cos(f*PI*.5),y+stem+R*(1.22*f+.18*sin(PI*f)),Z];
      for(const Z of [a-.039,b+.039]){
        box('stone',trim,x+s*(r+edge*.5),y,Z,edge,stem,.21);
        box('stone',grey,x+s*(r+edge*.5),y+stem-.19,Z,edge+.15,.21,.38);
      }
      for(let j=0;j<10;j++){
        const f=j/10,g=(j+1)/10;
        const p=curve(f,r,b),q=curve(g,r,b),u=curve(f,r,a),v=curve(g,r,a);
        const A=[p[0],y+h+.41,b],B=[q[0],y+h+.41,b],C=[u[0],y+h+.41,a],D=[v[0],y+h+.41,a];
        const wall=(a,b,c,d)=>face('stone',stone,...(s>0?[a,b,c,d]:[d,c,b,a]));
        wall(q,p,A,B);wall(u,v,D,C);
        wall(p,q,v,u);
        for(const Z of [a-.092,b+.092]){
          const outside=Z>b, r2=r+edge*(j===9?1.29:1);
          const band=[curve(f,r,Z),curve(f,r2,Z),curve(g,r2,Z),curve(g,r,Z)];
          if((s===1)!==outside)band.reverse();
          face('stone',j%2?trim:0xe4cdaa,...band);
        }
      }
      if(!open){
        const Z=a+.17;
        box('wood',walnut,x+s*r*.52,y,Z,.067,h-r*.59,.069);
        beam('wood',oak,[x+s*.52*r,y+stem,Z],[x,y+h-.16,Z],.078);
      }
    }
    if(!open){
      box('stone',trim,x,y-.17,z,r*2+.78,.21,d+.37);
      box('stone',trim,x,y,z,.112,h,.36);
      for(let j=1;j<=3;j++)box('wood',oak,x,y+stem*j*.25,a+.17,2*r,.055,.066);
    }
  }
  const wallTop=10.3;
  function facade(z,d,width,holes){
    let end=-width*.5;
    for(const [x,y,r,h,door] of holes){
      if(x-r>end)box('stone',stone,(end+x-r)*.5,-.2,z,x-r-end,wallTop+.2,d,.49,.91);
      if(y>0)box('stone',stone,x,-.2,z,r*2,y+.2,d,.47,.86);
      box('stone',stone,x,y+h+.41,z,r*2,wallTop-y-h-.41,d,.89,.78);
      arch(x,y,z,r,h,d,door?.37:.21,door===true);
      end=x+r;
    }
    if(width*.5>end)box('stone',stone,(end+width*.5)*.5,-.2,z,width*.5-end,wallTop+.2,d,.49,.91);
  }
  // Outer shell and three open banks of windows.
  box('stone',stone,0,-.43,-6.725,30,10.74,5.55,.52,.89);
  facade(9.125,.75,30,[[-6.83,2.56,.81,5.91],[-4.22,2.56,.81,5.91],[0,0,2.24,7.85,true],[4.22,2.56,.81,5.91],[6.83,2.56,.81,5.91]]);
  for(const s of sides)place(s*11.625,0,2.4,s*PI*.5,()=>{
    facade(0,6.75,12.7,[[-4.21,1.6,1.19,6.18],[0,1.6,1.19,6.18],[4.21,1.6,1.19,6.18]]);
    // The high reveals are divided by slender paired lights.
    for(const x of [-4.21,0,4.21]){
      box('stone',trim,x,1.6,-3.34,.13,6.17,.23);
      for(let i=0;i<3;i++)box('wood',walnut,x,2.72+1.14*i,-3.34,2.38,.062,.14);
    }
  });
  box('floor',0xdccab3,0,-.24,2.84,16.53,.44,13.54);
  box('stone',trim,0,.077,9.56,4.87,.125,1.07);
  box('wood',walnut,0,9.83,2.4,16.5,.46,12.7);
  for(const s of sides){
    for(let k=0;k<3;k++){
      const y=.2+k*.17,w=[.52,.39,.58][k];
      skirting(8.18*s,y,2.4,w,12.71,.17,k===1?grey:trim);
      skirting(0,y,-3.81,16.37,w,.17,k===1?grey:trim);
    }
    for(let j=0;j<15;j++){
      const z=-3.49+.843*j;
      box('wood',oak,7.88*s,.72,z,.2,.44,.77);
      box('wood',walnut,7.74*s,.79,z,.12,.28,.61);
    }
    box('wood',oak,7.93*s,1.12,2.39,.67,.13,12.54);
    // Massive strap-hung doors are held open alongside the entry.
    place(2.25*s,.21,9.54,-s*1.31,()=>{
      const X=-s*1.04;
      box('wood',oak,X,0,0,2.08,4.61,.21);
      for(let i=0;i<6;i++){
        const x=-s*(i+.5)*.341;
        box('wood',i%2?oak:walnut,x,0,.132,.322,4.61,.081);
      }
      for(const y of [.31,1.69,3.85,4.41]){
        box('solid',iron,X,y,0,2.14,.13,.38);
        for(let j=0;j<6;j++)box('gold',gold,-s*(.12+j*.36),y+.032,.2,.056,.056,.047);
      }
      box('gold',gold,X*1.69,1.39,.225,.174,.32,.084);
    });
  }

  // Hammer-beam roof, clustered columns and projecting corbels.
  for(const z of [-3.34,.32,4.53,8.21]){
    box('wood',oak,0,8.34,z,16.54,.54,.46,.42,.93);
    box('wood',walnut,0,8.28,z,16.55,.19,.59,.56,1);
    box('wood',oak,0,8.69,z,.57,1.33,.54);
    for(const s of sides){
      const x=6.47*s;
      shade(x,z,3.15,3.15,.215);
      box('stone',grey,x,.21,z,1.31,.26,1.31);
      round('stone',trim,x,.46,z,.76,.62,.31,8);
      round('stone',stone,x,.765,z,.5,.42,5.17,12,.58,.94);
      for(let j=0;j<6;j++){
        const f=tau*j/6;
        round('stone',trim,x+.4*sin(f),.79,z+.4*cos(f),.12,.089,5.06,6,.51,.95);
      }
      for(const y of [.87,1.11,4.96,5.66])round('stone',trim,x,y,z,.569,.567,.115,12,.68,1);
      round('stone',trim,x,5.78,z,.58,.85,.35,8,.68,.97);
      box('stone',stone,x,6.12,z,1.52,.21,1.5);
      box('wood',oak,x,6.22,z,.46,2.25,.47);
      beam('wood',oak,[x,6.33,z],[s*8.22,8.51,z],.31,.33);
      beam('wood',oak,[x,6.34,z],[s*3.24,8.43,z],.31,.32);
      beam('wood',walnut,[x,6.37,z],[s*2.73,8.51,z],.18,.47);
      beam('wood',oak,[s*5.26,8.76,z],[0,9.84,z],.31,.4);
      for(let j=0;j<6;j++){
        const x=s*(.43+.76*j);
        box('wood',oak,x,8.81,z,.12,.96-j*.167,.15);
      }
    }
  }
  for(let j=-6;j<=6;j++)box('wood',j%2?walnut:oak,j*1.24,9.6,2.39,.23,.24,12.67);
  // Raised dais and the woven runner.
  for(let j=0;j<3;j++){
    const depth=3.8-j*.46;
    box('floor',j%2?stone:trim,0,.2+.18*j,-3.95+depth*.5,10.44-j*.74,.18,depth);
    box('solid',gold,0,.32+.18*j,-3.95+depth,3.24,.045,.023);
  }
  function carpet(z,w,l,y){
    box('cloth',garnet,0,y,z,w,.016,l);
    for(const s of sides){
      for(const q of [.08,.28])box('solid',gold,(w*.5-q)*s,y+.021,z,.04,.011,l);
      for(let j=0;j<Math.floor(l/.29);j++){
        const x=(w*.5-.18)*s,Z=z-l*.5+.165+.29*j;
        face('solid',0xdda258,[x-.09,y+.027,Z],[x,y+.027,Z+.12],[x+.09,y+.027,Z],[x,y+.027,Z-.12]);
      }
    }
  }
  carpet(4.34,3.34,8.97,.211);carpet(-2.48,3.31,2.81,.743);
  // A heraldic sun in alternating relief.
  function sun(x,y,z,r){
    for(let i=0;i<16;i++){
      const a=i*tau/16;
      const p=(a,R)=>[x+cos(a)*R,y+sin(a)*R,z];
      face('gold',i%2?gold:pearl,p(a-.212,r*.23),p(a,r*(i%2?.61:1)),p(a+.212,r*.23));
      face('solid',pearl,[x,y,z+.015],p(a,r*.27),p(a+tau/16,r*.27));
    }
  }
  function banner(x,y,z,w,h,c){
    const n=w>3?56:36, loops=w>3?7:5;
    const [start,span]=w>3?[0,1024]:w>1?[1024,640]:[1664,384];
    function cloth(i,j){
      const u=i/n,v=j/12;
      const a=u*tau*loops+sin(v*4.5+u*6)*.34;
      const fold=cos(a)*(.061+.041*v)+.041*sin(u*tau*1.5+v*4);
      const t=(1-v)*(.77-1.54*abs(u-.5))**3;
      const low=y-.86*(1-2*abs(u-.5));
      const Y=low+v*(y+h-low)-.024*(1-v)*cos(a);
      const P=[x+(u-.5)*w*(1-.037*v),Y,z+fold+t*.12];
      return [P,[(start+4+(span-8)*u)/2048,.003+v*.994],.83+.17*cos(a)];
    }
    for(let i=0;i<n;i++)for(let j=0;j<12;j++){
      const q=[cloth(i,j),cloth(i+1,j),cloth(i+1,j+1),cloth(i,j+1)];
      face('hanging',0xffffff,...q.map(t=>t[0]),q.map(t=>t[1]),q.map(t=>t[2]));
    }
    box('gold',gold,x,y+h+.063,z,w+.48,.09,.11);
    for(let j=0;j<=loops;j++){
      const X=x+(j/loops-.5)*w*.965;
      box('gold',gold,X,y+h-.18,z+.062,.073,.36,.112);
    }
    for(const s of sides){
      box('wood',walnut,x+s*(w*.5+.17),y+h-.1,z-.21,.11,.23,.49);
      round('gold',gold,x+s*(w*.5+.17),y+h-.097,z,.061,.119,.14,6);
      round('gold',gold,x+s*(w*.5+.17),y+h+.04,z,.119,.011,.26,6);
    }
  }
  for(const s of sides){
    banner(s*3.89,1.91,-3.59,1.97,5.95,red);
    banner(s*5.68,3.54,-3.72,.88,4.16,navy);
  }
  banner(0,3.33,-3.6,4.45,5.47,navy);
  // Oak throne with inlaid rails and finials.
  shade(0,-2.63,3.8,2.54,.79);
  box('wood',walnut,0,.75,-2.69,1.81,.64,1.41);
  box('wood',oak,0,.77,-2.69,2,.12,1.56);
  box('gold',gold,0,.92,-2.69,1.94,.042,1.53);
  box('wood',oak,0,1.28,-2.69,1.94,.084,1.51);
  for(let j=-2;j<=2;j++)box('wood',oak,.33*j,.97,-1.97,.266,.29,.072);
  box('cloth',red,0,1.35,-2.58,1.59,.19,1.24);
  box('wood',oak,0,1.38,-3.22,1.81,2.41,.22);
  box('cloth',red,0,1.47,-3.085,1.46,1.91,.12);
  box('gold',gold,0,3.39,-3.09,1.73,.074,.081);
  for(let i=0;i<7;i++)for(let j=0;j<8;j++){
    const x=(i-3)*.202,y=1.64+j*.226;
    if(y>2.39&&abs(x)<.48)continue;
    face('cloth',garnet,[x-.102,y,-3.012],[x,y-.11,-3.025],[x+.102,y,-3.012],[x,y+.11,-3.025]);
    box('gold',gold,x,y-.09,-3.005,.036,.036,.04);
  }
  for(const s of sides){
    box('wood',oak,.86*s,1.32,-2.54,.19,.69,1.39);
    box('gold',gold,.86*s,1.96,-2.54,.23,.089,1.51);
    box('wood',walnut,.89*s,.74,-3.07,.24,3.13,.24);
    box('gold',gold,.79*s,.85,-2.925,.051,2.74,.051);
    round('wood',oak,.86*s,.84,-1.92,.137,.117,1.12,10);
    for(const y of [1.06,1.16,1.76,1.92])round('gold',gold,.86*s,y,-1.92,.17,.16,.058,10);
    for(const y of [1.53,3.43,3.54,3.81])box('gold',gold,.89*s,y,-3.07,.3,.059,.31);
    for(let i=0;i<6;i++){
      const h=.81-i*.13;
      round('wood',oak,s*(i+.5)*.134,3.48,-3.16,.075,.047,h,8);
    }
    finial(.89*s,3.88,-3.07,.56);
    beam('gold',gold,[.83*s,3.56,-3.1],[0,4.18,-3.1],.085);
    face('wood',oak,[0,3.55,-3.13],[.88*s,3.55,-3.13],[0,4.17,-3.13]);
  }
  sun(0,2.86,-3.005,.37);
  // Candles, hanging iron hoops and tiered brass fittings.
  function candle(x,y,z,h=.25){
    round('gold',gold,x,y-.041,z,.062,.136,.074,8);
    round('gold',gold,x,y+.031,z,.136,.068,.038,8);
    round('solid',wax,x,y+.06,z,.049,.047,h,6);
    round('solid',dark,x,y+h+.06,z,.013,.01,.051,5);
    round('glow',0xffd887,x,y+h+.084,z,.012,.049,.065,7);
    round('glow',0xffd887,x,y+h+.149,z,.049,0,.158,7);
    flames.push(...world([x,y+h+.184,z+.035]));
  }
  function candlestand(x,y,z,h){
    round('solid',iron,x,y,z,.431,.406,.091,12);
    round('gold',gold,x,y+.09,z,.39,.23,.16,12);
    round('solid',iron,x,y+.24,z,.172,.068,h-.28,12);
    for(const f of [.23,.32,.78,1]){
      const Y=y+h*f;
      round('gold',gold,x,Y-.11,z,.122,.184,.066,12);
      round('gold',gold,x,Y-.044,z,.184,.123,.068,12);
      round('solid',iron,x,Y+.024,z,.136,.12,.048,10);
    }
    for(let j=0;j<6;j++){
      const a=j*tau/6;
      beam('gold',gold,[x+.124*sin(a),y+.45,z+.124*cos(a)],[x+.087*sin(a),y+1.28,z+.087*cos(a)],.041);
    }
    for(const s of sides){
      const curve=a=>[x+s*(.215-.21*cos(a)),y+h-.095-.4*sin(a),z];
      for(let j=0;j<9;j++)beam('gold',gold,curve(PI*j/9),curve(PI*(j+1)/9),.061);
      beam('solid',iron,[x,y+h-.49,z],[x+s*.426,y+h-.11,z],.068);
      candle(x+s*.426,y+h-.097,z,.38);
    }
    candle(x,y+h+.04,z,.51);
  }
  for(const s of sides)candlestand(2.21*s,.77,-2.23,1.71);
  for(const [r,y,n] of [[1.42,6.14,16],[.86,7.06,12]]){
    for(let j=0;j<n;j++){
      const a=tau*j/n,b=tau*(j+1)/n;
      const at=(a,Y,radius=r)=>[radius*sin(a),Y,3+radius*cos(a)];
      beam('solid',iron,at(a,y),at(b,y),.146,.12);
      for(const dy of [.082,-.082])beam('gold',gold,at(a,y+dy),at(b,y+dy),.039,.159);
      const [X,Y,Z]=at((a+b)*.5,y-.22,r*.96);
      beam('solid',iron,at(a,y-.08),[X,Y,Z],.039);
      beam('solid',iron,at(b,y-.08),[X,Y,Z],.039);
      round('gold',gold,X,Y-.131,Z,.015,.076,.11,6);
      round('gold',gold,X,Y-.021,Z,.076,.029,.093,6);
      candle(...at(a,y+.125),.257+(j%3)*.043);
      if(j%2===0){
        beam('solid',iron,at(a,y),[0,y-.23,3],.061);
        beam('gold',gold,at(a,y+.09),at(a,y+.21,.99*r),.127);
      }
      if(j%4===0){
        beam('solid',iron,at(a,y),[0,8.68,3],.034);
        for(let k=1;k<14;k++){
          const f=k/14,p=at(a,y+f*(8.68-y),r*(1-f));
          round('gold',gold,p[0],p[1],p[2],.039,.043,.052,5);
        }
      }
    }
  }
  round('solid',iron,0,5.75,3,.137,.074,4.09,12);
  for(const y of [5.63,6.68,7.91,8.28]){
    round('gold',gold,0,y,3,.089,.223,.129,12);
    round('gold',gold,0,y+.126,3,.223,.114,.131,12);
  }
  round('gold',gold,0,5.27,3,.008,.174,.37,10);
  // Twin banqueting tables, trestles, benches and place settings.
  for(const s of sides)place(s*4.09,0,3.64,0,()=>{
    shade(0,0,4.32,8.41,.218);
    for(let k=-2;k<=2;k++)box('wood',k%2?oak:0xb16c3f,.326*k,1.023,0,.315,.13,6.49);
    for(const j of [-1,0,1]){
      const z=j*2.7;
      for(const a of sides){
        beam('wood',walnut,[a*.58,.21,z],[-a*.39,1.06,z],.14);
        box('wood',oak,a*1.18,.2,z,.26,.46,.31);
      }
      box('wood',walnut,0,.87,z,1.6,.17,.21);
    }
    for(const a of sides){
      box('wood',oak,a*1.18,.646,0,.47,.137,6.27);
      for(let j=0;j<6;j++){
        const x=.51*a,z=j-2.51;
        round('solid',0xe4d9c8,x,1.156,z,.167,.217,.043,10);
        round('solid',0xb8a794,x,1.2,z,.161,.171,.013,10);
        const X=.34*a,Z=z+.274;
        round('gold',gold,X,1.16,Z,.067,.035,.13,6);
        round('gold',gold,X,1.28,Z,.039,.1,.119,7);
        round('solid',wine,X,1.396,Z,.081,.081,.009,7);
        box('solid',0xa4a6a8,.53*a,1.157,z-.26,.29,.027,.034);
      }
    }
    box('cloth',navy,0,1.155,0,.409,.01,6.49);
    for(const s of sides){
      box('solid',gold,.16*s,1.168,0,.019,.015,6.49);
      box('cloth',navy,0,.71,3.259*s,.409,.461,.033);
      for(const a of sides)box('solid',gold,.161*a,.71,3.261*s,.019,.461,.039);
    }
    for(const j of [-1,0,1]){
      candle(0,1.174,j*2.19,.31);
      round('solid',0x4b6938,0,1.17,j*1.78+.63,.113,.112,.23,8);
      round('solid',0x4b6938,0,1.4,j*1.78+.63,.112,.044,.077,8);
      round('solid',0x4b6938,0,1.474,j*1.78+.63,.043,.043,.152,8);
    }
  });
  flush('Royal hall',localLighting);
  // One transparent batch for the warm aureoles at all the wicks.
  const emitters=new THREE.BufferGeometry();
  emitters.setAttribute('position',new THREE.Float32BufferAttribute(flames,3));
  const light=new THREE.PointsMaterial({
    color:0xff9c45,transparent:true,opacity:.51,blending:THREE.AdditiveBlending,
    depthWrite:false,size:2.18,toneMapped:false
  });
  light.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_particle_fragment>',`
      float radius=2.*length(gl_PointCoord-.5);
      diffuseColor.a*=max(0.,exp(-4.3*radius)-.014)+.62*exp(-63.*radius*radius);
    `);
  };
  const glows=new THREE.Points(emitters,light);glows.name='Candlelight';scene.add(glows);
}
