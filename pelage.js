import * as T from './lib/three.core.min.js';

// Author a coat flow map per animal. Short-billed fibres on the snout,
// longer raised tufts below the jaw, shoulders, belly and tail. Each
// triangle shares the bind position normals and joint weights of its root.
const {sqrt,hypot,max,min,abs,sin,cos}=Math;
const clamp=v=>max(0,min(1,v));
export function groom(geo,config){
  const {H,head,hz,neck,ears,tail,tip,types,deer,buck,species,seed}=config;
  const heightScale=sqrt(H);
  const {position:P,normal:N,color:C,skinWeight:W,skinIndex:S}=geo.attributes;
  const n=P.count,idx=geo.index.array;
  let state=seed|1;
  const rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  const A=P.array,B=N.array;
  const fox=species==='fox',squirrel=species==='squirrel',boar=species==='boar',goat=species==='goat';
  const budget=deer?(buck?36500:25500):boar?21000:goat||fox?19500:squirrel?15500:14500;
  const capacity=n+budget*3;
  const positions=new Float32Array(capacity*3),normals=new Float32Array(capacity*3);
  const color=new Float32Array(capacity*3),skin=new Uint16Array(capacity*4);
  const weights=new Float32Array(capacity*4),coat=new Float32Array(capacity*4);
  const triangles=new Uint32Array(idx.length+budget*3);
  positions.set(A);normals.set(B);color.set(C.array);skin.set(S.array);weights.set(W.array);triangles.set(idx);
  const areas=new Float32Array(idx.length/3);
  let total=0;
  const res=1.03/heightScale;
  // The primary index on the sculpted skull is Neck even where its weight
  // is zero. Interpolate the groom from the actual neck and skull weights.
  const skull=new Float32Array(n);
  const influence=(i,id)=>(S.getX(i)===id?W.getX(i):0)+(S.getY(i)===id?W.getY(i):0);
  for(let i=0;i<n;i++){
    const x=P.getX(i),y=P.getY(i),z=P.getZ(i),joint=S.getX(i);
    let zone=types[i]||0;
    if(!zone&&ears.some(({e})=>e.id===joint))zone=2;
    let u=y+.34*x,v=z+.17*x;
    const leg=clamp((.61-y/H)*5);
    skull[i]=influence(i,head.id);
    const throat=deer?clamp((z-.42)*3)*clamp((hz+.045-z)*7):influence(i,neck.id);
    if(zone===3){u=x+z*.75;v=y;}
    else if(leg>.01&&joint!==tail.id){
      u+=(z-y+x*.41)*leg;v+=(y-z)*leg;
    }else if(!deer&&joint===tail.id){
      if(squirrel){
        const turn=clamp((y/H-1.74)*1.24);
        u=z+.27*x+(y-z)*turn;v=y+(z-y)*turn;
      }else u=y+.22*x+.16*z;
    }else if(throat>0){
      u-=(.9*z+.014*sin(z*13))*throat;v+=.31*y*throat;
    }else if(zone===2){u=x+.2*z;v=y;}
    coat[i*4]=u*res;coat[i*4+1]=v*res;coat[i*4+2]=zone;coat[i*4+3]=throat;
  }
  for(let k=0;k<idx.length;k+=3){
    const i=idx[k]*3,j=idx[k+1]*3,l=idx[k+2]*3;
    const u=A[j]-A[i],v=A[j+1]-A[i+1],w=A[j+2]-A[i+2];
    const x=A[l]-A[i],y=A[l+1]-A[i+1],z=A[l+2]-A[i+2];
    const zone=coat[idx[k]*4+2];
    if(zone===0||zone===2){
      const r=v*z-y*w,s=w*x-z*u,t=u*y-v*x;
      const brush=!deer&&(fox||squirrel)&&S.getX(idx[k])===tail.id;
      total+=sqrt(r*r+s*s+t*t)*(brush?2.16:1+coat[idx[k]*4+3]*.84);
    }
    areas[k/3]=total;
  }
  const ids=new Uint16Array(4),ws=new Float64Array(4);
  let cursor=n,tri=0;
  for(let g=0;g<budget;g++){
    const sample=(g+rand())*total/budget;
    while(tri<areas.length-1&&areas[tri]<=sample)tri++;
    const i=idx[tri*3],j=idx[tri*3+1],l=idx[tri*3+2];
    const a=sqrt(rand()),u=1-a,v=rand()*a,w=a-v;
    const X=u*A[3*i]+v*A[3*j]+w*A[3*l],Y=u*A[3*i+1]+v*A[3*j+1]+w*A[3*l+1],Z=u*A[3*i+2]+v*A[3*j+2]+w*A[3*l+2];
    const nx=u*B[3*i]+v*B[3*j]+w*B[3*l],ny=u*B[3*i+1]+v*B[3*j+1]+w*B[3*l+1],nz=u*B[3*i+2]+v*B[3*j+2]+w*B[3*l+2];
    const ear=coat[4*i+2]===2,face=skull[i]*u+skull[j]*v+skull[l]*w;
    const throat=coat[4*i+3]*u+coat[4*j+3]*v+coat[4*l+3]*w,foot=Y<H*.45;
    const brush=S.getX(i)===tail.id||S.getX(i)===tip.id;
    const mane=boar?clamp((Y/H-.83)*3.4)*clamp(1-abs(X/H)*6)*clamp((.701-Z/H)*4):0;
    const ruff=fox?clamp(1-abs(Y/H-.881)*1.88)*clamp(1-abs(Z/H-1.01)*4.4):0;
    const back=goat?.011*clamp(.68-Y/H)*2.4:0;
    const length=deer?.016+throat*(buck?.038:.017)+.013*clamp(-ny):
      (boar?.021+.051*mane:fox?.022:goat?.026:.015)+.015*throat+.014*clamp(-ny)+back;
    const size=ear?.006:brush?(fox?.066:squirrel?.074:.025):foot?.008:
      length*(1-face)+.006*face+.031*ruff;
    const len=size*heightScale*(.57+rand()*.92),width=len*(.011+rand()*.032);
    const wave=.26*sin(Y*37+Z*19);
    let fx=(rand()-.5)*.55+wave,fy=ear?1:brush?-.41:foot?-1:-.38-throat*.54+.45*face,
      fz=ear?.01:foot?.11:-1+.17*wave;
    if(squirrel&&brush){
      // Follow the curve up from the rump and forward across the plume.
      const turn=clamp((Y/H-1.48)*.92);
      fy=1-.69*turn;fz=-.34+1.52*turn;
    }else if(fox&&brush)fy=clamp((-Z/H-1.11)*1.32)-.44;
    else if(boar)fy+=.73*mane;
    else if(goat&&!ear)fy-=.38*(1-face);
    let dot=fx*nx+fy*ny+fz*nz;
    fx-=nx*dot;fy-=ny*dot;fz-=nz*dot;
    const len0=len/max(.36,hypot(fx,fy,fz));
    const lift=rand()*.51+.14+(.18+.254*mane)*(boar?1-face:0)+Number(brush)*.26;
    fx=fx*len0+nx*len*lift;fy=fy*len0+ny*len*lift;fz=fz*len0+nz*len*lift;
    const tx=fy*nz-fz*ny,ty=fz*nx-fx*nz,tz=fx*ny-fy*nx;
    const wide=width/max(.0001,hypot(tx,ty,tz)),shade=deer?.84+rand()*.31:.66+rand()*.65;
    const sunTip=deer?.13:boar?.37:brush?.49:.25;
    // Barycentric bone weights prevent a hair from swimming across a joint.
    let used=0;
    for(let q=0;q<3;q++){
      const vertex=q===0?i:q===1?j:l,alpha=q===0?u:q===1?v:w;
      for(let h=0;h<4;h++){
        const wt=alpha*weights[4*vertex+h];
        if(!wt)continue;
        const id=skin[4*vertex+h];
        let at=0;
        while(at<used&&ids[at]!==id)at++;
        if(at<used)ws[at]+=wt;
        else if(used<4){ids[used]=id;ws[used++]=wt;}
        else ws[0]+=wt;
      }
    }
    const rootShift=-.055*len;
    for(let m=0;m<3;m++,cursor++){
      const r=cursor*3,o=cursor*4,p=m===2?1:0,s=m===0?-wide:m===1?wide:0;
      positions[r]=X+tx*s+fx*p+nx*rootShift;positions[r+1]=Y+ty*s+fy*p+ny*rootShift;positions[r+2]=Z+tz*s+fz*p+nz*rootShift;
      normals[r]=nx;normals[r+1]=ny;normals[r+2]=nz;
      for(let b=0;b<3;b++)color[r+b]=(.96+sunTip*p)*shade*(color[3*i+b]*u+color[3*j+b]*v+color[3*l+b]*w);
      for(let b=0;b<used;b++){skin[o+b]=ids[b];weights[o+b]=ws[b];}
      coat[o]=coat[4*i]*u+coat[4*j]*v+coat[4*l]*w+Math.sign(s)*width*res;
      coat[o+1]=coat[4*i+1]*u+coat[4*j+1]*v+coat[4*l+1]*w+len*p*res;
      coat[o+2]=5;
      triangles[idx.length+cursor-n]=cursor;
    }
  }
  const result=new T.BufferGeometry();
  for(const [key,array,width] of [['position',positions,3],['normal',normals,3],['color',color,3],['skinWeight',weights,4],['skinIndex',skin,4],['pelage',coat,4]])
    result.setAttribute(key,new T.BufferAttribute(array,width));
  result.setIndex(new T.BufferAttribute(triangles,1));
  return result;
}
