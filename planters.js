import * as T from 'three';
import {lightField} from './lamps.js';
import {weavePlants} from './foliage.js';

// Street-level window gardens. The timber frames, ironwork and plants are
// built in sill coordinates so each box follows its cottage, including yaw.
export function createPlanters(scene,land,keep){
  const {cos,sin,PI}=Math, tau=2*PI;
  const box={p:[],c:[],i:[],uv:[]},sprawl={p:[],c:[],i:[]};
  const tint=new T.Color(),signs=[-1,1];
  const schemes=[
    [0xb3163b,0xee4352,0xffe5ce,0x9d623c], // red geraniums
    [0x6453d1,0xb69dfa,0xfff6df,0x7da59d], // violas and white daisies
    [0xffaa14,0xfe611b,0xe83d3c,0xab754b], // marigolds
    [0xb51d68,0xe85480,0xfebda1,0x709baa], // pink pelargoniums
    [0x6443a7,0x6c89ee,0xffb936,0xb47145]
  ];
  const greens=[0x264f21,0x387732,0x56912e,0x78aa35,0x749940,0x44722e];
  let seed=510631;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const range=(a,b)=>a+(b-a)*rnd(),green=()=>greens[Math.floor(rnd()*greens.length)];
  const offset=([x,y,z],a,b,c)=>[x+a,y+b,z+c];
  const motion=[];
  let X,Y,Z,C,S,planting=false;
  function vertex(data,[x,y,z],hex,gain=1){
    data.p.push(X+x*C+z*S,Y+y,Z-x*S+z*C);
    if(data===sprawl){
      if(planting)motion.push(Math.min(.061,Math.abs(y)*.113)*65535,45600,38900);
      else motion.push(0,0,0);
    }
    tint.setHex(hex).multiplyScalar(gain);
    data.c.push(tint.r,tint.g,tint.b);
    return data.p.length/3-1;
  }
  const v=(p,c,k)=>vertex(sprawl,p,c,k);
  function face(data,a,b,c,d,hex,gain,width,height){
    const n=vertex(data,a,hex,gain*.85);
    vertex(data,b,hex,gain*.85);vertex(data,c,hex,gain);vertex(data,d,hex,gain);
    data.i.push(n,n+1,n+2,n,n+2,n+3);
    if(data.uv){
      const u=Z+.53*a[0],w=X+.34*a[1],horiz=width>height;
      for(const [s,t] of [[0,0],[width,0],[width,height],[0,height]]){
        data.uv.push(u+(horiz?t:s)*.72,w+(horiz?s:t)*.72);
      }
    }
  }
  function plank(x,y,z,w,h,d,hex,material=box){
    const a=x-w*.5,b=x+w*.5,l=y-h*.5,t=y+h*.5,f=z+d*.5,r=z-d*.5;
    const A=[a,l,f],B=[b,l,f],D=[a,t,f],E=[b,t,f];
    const P=[a,l,r],Q=[b,l,r],U=[a,t,r],V=[b,t,r];
    const k=material===box?2.22:1;
    face(material,A,B,E,D,hex,k,w,h);face(material,Q,P,U,V,hex,k,w,h);
    face(material,P,A,D,U,hex,k*.86,d,h);face(material,B,Q,V,E,hex,k*.86,d,h);
    face(material,D,E,V,U,hex,k,w,d);face(material,P,Q,B,A,hex,k*.51,w,d);
  }
  function stem(a,b,r,col){
    // Two angled faces give the stems a silhouette from either side.
    const n=v(offset(a,r,0,-r*.36),col,.59);
    v(offset(a,-r,0,-r*.36),col,.72);v(offset(a,0,0,r),col,.54);
    v(offset(b,.62*r,0,0),col,.95);v(offset(b,-.62*r,0,0),col);v(offset(b,0,0,r*.65),col,.85);
    sprawl.i.push(n,n+2,n+3,n+2,n+5,n+3,n+1,n+4,n+2,n+2,n+4,n+5);
  }
  function stud(p,r,hex){
    const n=v(offset(p,0,0,r*.66),hex,1.18);
    for(let i=0;i<6;i++){
      const a=i*PI/3;v(offset(p,cos(a)*r,sin(a)*r,0),hex,.72+.22*sin(a));
      sprawl.i.push(n,n+1+i,n+1+(i+1)%6);
    }
  }
  function windowBox(col){
    const forged=0x3e3530;
    // Inset soil sits below the raised rim. The old wall sill extends
    // below it, making a seat for the back of the box.
    plank(0,-.042,.342,1.31,.089,.298,0x332012,sprawl);
    plank(0,-.289,.334,1.39,.061,.38,0x855234);
    for(const s of signs){
      plank(s*.676,-.144,.338,.054,.318,.416,col);
      plank(s*.68,-.014,.335,.07,.059,.451,0xc89967);
    }
    for(let j=0;j<3;j++)plank(0,-.258+j*.099,.517,1.365,.097,.058,col);
    plank(0,-.007,.518,1.456,.058,.089,0xc59560);
    plank(0,-.297,.53,1.39,.038,.056,0x714524);
    for(const s of signs){
      const x=s*.486;
      plank(x,-.175,.561,.061,.29,.023,forged,sprawl);
      plank(x,-.336,.292,.083,.052,.564,forged,sprawl);
      plank(x,-.421,.073,.092,.272,.057,forged,sprawl);
      for(const y of [-.081,-.253])stud([x,y,.572],.015,0xd9ae65);
      // Curved iron corbels.
      let q=[x,-.542,.085];
      for(let j=1;j<=8;j++){
        const t=j/8,p=[x,-.542+.218*(2*t-t*t),.085+.427*t];
        face(sprawl,offset(q,-.021,0,0),offset(q,.021,0,0),offset(p,.021,0,0),offset(p,-.021,0,0),forged,1);
        face(sprawl,q,offset(q,0,-.028,0),offset(p,0,-.028,0),p,forged,.9);
        q=p;
      }
    }
  }
  // A cupped and folded leaf with a raised central rib.
  function leaf(p,a,l,h,w,c){
    const u=cos(a),z=sin(a),M=offset(p,u*l*.47,h*.45+.024,z*l*.47);
    const n=v(p,c,.35);
    v(offset(M,z*w,-w*.42,-u*w),c,.83);v(M,c,1.19);v(offset(M,-z*w,-w*.42,u*w),c,.92);
    const t=v(offset(p,l*u,h,l*z),c,1.09);
    sprawl.i.push(n,n+1,n+2,n,n+2,n+3,n+1,n+4,n+2,n+2,n+4,n+3);
    if(w>.031){
      const edge=offset(p,u*l*.76,h*.76+.009,z*l*.76);
      const m=v(offset(edge,z*w*.73,-.28*w,-u*w*.73),c,.82);
      v(offset(edge,-z*w*.73,-.28*w,u*w*.73),c,.96);
      sprawl.i.push(n+1,m,t,n+3,t,m+1);
    }
  }
  function blossom(p,r,col,petals=5){
    const pitch=range(.2,1.15),a0=range(0,tau);
    const U=cos(pitch),V=sin(pitch);
    // Lift the petal edges and tilt flowers outward from the glass.
    const petal=(a,d,w,h)=>offset(p,cos(a)*d-sin(a)*w,(sin(a)*d+cos(a)*w)*U+h*V,-(sin(a)*d+cos(a)*w)*V+h*U);
    const n=v(p,col,.42),heart=v(petal(0,0,0,.33*r),0xfdb620,1.19);
    for(let j=0;j<petals;j++){
      const a=a0+j*tau/petals,u=r*range(.83,1.08),w=u*(petals===5?.45:.24);
      const lip=.34+.14*cos(a*3);
      const m=v(petal(a,.62*u,w,.28*r),col,.82);
      v(petal(a,.58*u,-w,.24*r),col,.99);
      v(petal(a,.94*u,.61*w,lip*r),col,1.39);
      v(petal(a,.96*u,-.54*w,lip*r),col,1.12);
      v(petal(a,.56*u,0,.13*r),col,.72);
      v(petal(a,u,0,(lip-.06)*r),col,1.32);
      const rim=v(petal(a,.22*r,0,.18*r),0xffd65a,.95);
      sprawl.i.push(n,m,m+4,n,m+4,m+1,m,m+2,m+4,m+4,m+2,m+5,m+5,m+3,m+4,m+4,m+3,m+1,
        heart,rim,heart+7+7*((j+1)%petals));
    }
  }
  function trailers(scheme,tall){
    for(const side of [-1,0,1]){
      const x=side*.565+range(-.062,.062),height=range(.23,tall?.62:.49);
      let q=[x,.026,.395];
      for(let j=0;j<=7;j++){
        const p=[x+.073*sin(j*.71+side+X),.076-height*j/7,.626+.057*sin(.8*j)];
        stem(q,p,.006,0x4b7127);q=p;
        for(const s of signs)leaf(p,1.57+s*1.32,range(.068,.125),range(-.098,.012),.038,green());
        if(j%3===0)blossom(offset(p,0,0,.043),range(.024,.041),scheme[2]);
      }
    }
  }
  const seats=keep.windowSeats;
  for(const {at,yaw,side,bay,planted,gable} of seats){
    // Vary the occupancy in alleys and leave some windows free for shutters.
    if(side===2&&bay!==1)continue;
    if((side===1||side===3)&&bay%2===1)continue;
    [X,Y,Z]=at;C=cos(yaw);S=sin(yaw);
    const scheme=schemes[Math.floor(rnd()*schemes.length)];
    planting=false;
    if(!planted)windowBox(scheme[3]);
    planting=true;
    trailers(scheme,gable);
    if(planted)continue;
    const count=side?9:13;
    for(let j=0;j<count;j++){
      const x=(j/(count-1)-.5)*1.19;
      const p=[x,0,range(.305,.488)],a=j*2.39996;
      const q=offset(p,.042*cos(a),.144+range(.023,.17),.068*sin(a));
      stem(p,q,.008,0x63842c);
      for(let k=0;k<7;k++){
        const t=k/7;
        leaf(offset(p,.035*t*cos(a),t*q[1]*.83,.061*t*sin(a)),a+k*2.4,range(.082,.183),range(-.055,.106),range(.031,.068),green());
      }
      const main=scheme[j%5===1?2:j%2];
      if(!side&&j%3===1){
        for(let k=0;k<6;k++){
          const b=k*2.4;
          const floret=offset(q,.063*cos(b),.065*sin(b),.03+.028*cos(b*2));
          stem(q,floret,.004,0x799b37);
          blossom(floret,range(.036,.052),main);
        }
      }else blossom(q,range(.059,.091),main,j%3===0?9:5);
    }
  }
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.85,side:T.DoubleSide});
  lightField(material);
  weavePlants(material,{fade:[88,124]});
  const meshes=[];
  for(const [data,mat,part] of [[box,keep.wood,'joinery'],[sprawl,material,'flowers and ironwork']]){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(data.p,3));
    g.setAttribute('color',new T.Float32BufferAttribute(data.c,3));
    if(data.uv)g.setAttribute('uv',new T.Float32BufferAttribute(data.uv,2));
    if(data===sprawl)g.setAttribute('plantFlex',new T.Uint16BufferAttribute(motion,3,true));
    g.setIndex(data.i);g.computeVertexNormals();g.computeBoundingSphere();
    const mesh=new T.Mesh(g,mat);
    mesh.receiveShadow=true;mesh.castShadow=part==='joinery';
    mesh.name='Window boxes · '+part;
    meshes.push(mesh);scene.add(mesh);
  }
  return {update(camera){
    for(const mesh of meshes){
      const {center,radius}=mesh.geometry.boundingSphere;
      mesh.visible=camera.position.distanceToSquared(center)<(radius+148)**2;
    }
  }};
}
