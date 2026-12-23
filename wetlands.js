import * as T from 'three';
import { lightField } from './lamps.js';
import {weavePlants,plantShadows,foliageUniforms} from './foliage.js';

// River and lake plantings share the boats' waterline. Each upland pond
// has its own water level and a few sheltered patches along its banks.
export function createWetlands(scene,land,ground){
  const {sin,cos,PI}=Math,tau=2*PI;
  let seed=7431;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const range=(lo,hi)=>lo+(hi-lo)*random();
  const palette=a=>a[Math.floor(random()*a.length)];
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  lightField(mat);
  weavePlants(mat,{fade:[145,198]});
  const color=new T.Color();
  const beds=[];
  const P=[],C=[],I=[],F=[];
  // Floating pads and duckweed retain moisture but sit on the waterline.
  // The same three packed weights are read by the colour and shadow passes.
  function point(x,y,z,c,light=1,bend=0,transmission=.34,dew=.94){
    color.setHex(c).multiplyScalar(light);
    C.push(color.r,color.g,color.b);
    P.push(x,y,z);
    F.push(Math.round(bend*65535),Math.round(transmission*65535),Math.round(dew*65535));
    return P.length/3-1;
  }
  function panel(a,b,c,d){I.push(a,b,c,b,d,c);}
  function bed(name,material=mat) {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(P,3));
    g.setAttribute('color',new T.Float32BufferAttribute(C,3));
    if(material===mat)g.setAttribute('plantFlex',new T.Uint16BufferAttribute(F,3,true));
    if(material.map){
      // The same gravel and normal maps already used along the tide line.
      const uv=[];
      for(let i=0;i<P.length;i+=3){
        uv.push((P[i]+.32*P[i+1])*.49,(P[i+2]+.43*P[i+1])*.49);
      }
      g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    }
    g.setIndex(I);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const mesh=new T.Mesh(g,material);
    if(material===mat){
      g.boundingSphere.radius+=.59;
      mesh.customDepthMaterial=plantShadows(mat);
    }
    mesh.name=name;
    mesh.receiveShadow=true;
    mesh.castShadow=true;
    scene.add(mesh);
    beds.push(mesh);
    P.length=C.length=I.length=F.length=0;
    return mesh;
  }

  // A folded blade or petal. Sections give distance from the root,
  // elevation, half-width and colour. The midrib has its own profile.
  const petal=[.24,.78,.81],sword=[.171,.86,.97],reed=[.18,.9,.88];
  function blade(x,y,z,a,s,sections,[travel,transmission,dew]=petal,anchor=0){
    const dx=cos(a),dz=sin(a);
    let prev;
    for(const [reach,h,w,c] of sections){
      const X=x+dx*reach*s,Z=z+dz*reach*s,Y=y+h*s;
      // Keep the entire cross-section together, including the raised vein.
      const bend=anchor+s*travel*(Math.max(0,h)**2+.45*reach**2);
      const start=point(X+dz*w*s,Y,Z-dx*w*s,c,.76,bend,transmission,dew);
      point(X,Y+w*s*.36,Z,c,1.05,bend,transmission,dew);
      point(X-dz*w*s,Y,Z+dx*w*s,c,.91,bend,transmission,dew);
      if(prev!==undefined){
        panel(prev,prev+1,start,start+1);
        panel(prev+1,prev+2,start+1,start+2);
      }
      prev=start;
    }
  }

  // Joined cross-sections keep stems and brown velvet seed heads aligned.
  function spindle(x,y,z,leanX,leanZ,s,profile,n=6,travel=0){
    let prev;
    function ring(h,r,col,intermediate=false){
      const next=P.length/3;
      // A cattail's seed head follows the tangent of the supporting stalk.
      const head=h>1.12;
      const bend=s*travel*(head?1.12**2+2.24*(h-1.12):Math.max(0,h)**2);
      for(let j=0;j<n;j++){
        const a=j*tau/n;
        const tint=intermediate?.96+.09*sin(3*a):range(.85,1.07);
        point(x+s*(leanX*h+cos(a)*r),y+s*h,z+s*(leanZ*h+sin(a)*r),col,tint,bend,head?.09:.44,head?.27:.71);
        if(prev!==undefined){
          const k=(j+1)%n;
          panel(prev+j,next+j,prev+k,next+k);
        }
      }
      prev=next;
    }
    for(let i=0;i<profile.length;i++){
      const [h,r,col]=profile[i];
      // Add bend points only to long internodes, keeping the seeding of
      // all the following leaves, plant sizes and planting sites unchanged.
      if(i&&h-profile[i-1][0]>.55){
        const [H,R]=profile[i-1];
        for(const t of [.34,.67])ring(H+(h-H)*t,R+(r-R)*t,col,true);
      }
      ring(h,r,col);
    }
  }

  function lily(x,y,z,s,pink){
    // Broad open outer petals and a smaller whorl cradling golden stamens.
    const low=pink?0xa82359:0xb9a56c,mid=pink?0xf176a5:0xffebbe,tip=pink?0xffe0ef:0xfffff8;
    for(let k=0;k<3;k++){
      const count=9-2*k;
      for(let i=0;i<count;i++){
        const a=tau*i/count+k*1.58+range(-.11,.11);
        const r=.129-.031*k,h=.06+.04*k;
        blade(x,y,z,a,s*range(.89,1.07),[
          [.009,.009,.004,low],[r*.58,.026+.015*k,.031,mid],
          [r*.92,h*.79,.021,tip],[r,h,.0008,tip]
        ]);
      }
    }
    spindle(x,y,z,0,0,s,[[.005,.029,0x819746],[.042,.04,0xe48b19],[.058,.001,0xffbb26]],8);
    for(let i=0;i<13;i++){
      blade(x,y+.029*s,z,i*2.4,s,[[.008,.003,.008,0xdc6315],[.03,range(.041,.065),.002,0xffdc3d]]);
    }
  }

  function pad(x,z,r,a,tint,level=0) {
    // The radial slit reaches the vein junction. Scallop and lift the margin
    // instead of drawing a flat disc. Keep every point above the water.
    const y=level+range(.006,.011);
    const notch=range(.13,.29);
    const root=point(x,y,z,0x819145,.94);
    const steps=22;
    let prev;
    for(let i=0;i<=steps;i++){
      const t=notch+i*(tau-2*notch)/steps;
      const radius=r*(1+.054*sin(t*3)+.035*cos(t*8)+.1*cos(t));
      const dx=radius*cos(a+t),dz=radius*sin(a+t);
      const vein=i%2===0;
      const mid=point(x+dx*.67,y+(vein?.005:.002),z+dz*.67,tint,vein?1.42:.96);
      point(x+dx*.96,y+.007+.005*sin(t*5),z+dz*.96,tint,range(.79,1.28));
      point(x+dx,y+.012+.007*sin(t*5)+.014*Math.pow(Math.abs(cos(t*.5)),12),z+dz,
        i%3?0x92a647:0x8b7131,range(.72,1.14));
      if(vein && i>0 && i<steps){
        // A fine, tapered rib follows the raised ridges of each leaf.
        const id=point(x+dx*.04+dz*.007,y+.001,z+dz*.04-dx*.007,0xabb75b);
        point(x+dx*.04-dz*.007,y+.001,z+dz*.04+dx*.007,0xabb75b);
        point(x+dx*.7,y+.006,z+dz*.7,0x80a246);
        I.push(id,id+1,id+2);
      }
      if(prev!==undefined){
        I.push(root,mid,prev);
        panel(prev,mid,prev+1,mid+1);
        panel(prev+1,mid+1,prev+2,mid+2);
      }
      prev=mid;
    }
    return y;
  }

  function duckweed(x,z,s){
    for(let i=0;i<26;i++){
      const a=i*2.4,r=s*.48*Math.sqrt(random());
      const X=x+r*cos(a),Z=z+r*sin(a)*.62;
      const h=range(.003,.009);
      const col=palette([0x80a348,0xaab840,0x679b41]);
      const radius=range(.012,.031)*s;
      for(let j=0;j<5;j++){
        const b=tau*j/5;
        const p=point(X+cos(b)*radius,h,Z+sin(b)*radius,col,range(.7,1.2));
        if(j>1)I.push(p-j,p,p-1);
      }
    }
  }

  // Loose fans of differently aged leaves; larger outer leaves are the
  // shallow yellow-greens, with new blue-green and bronze leaves among them.
  function pool(x,z,a,count,pink){
    const disks=[];
    for(let i=0;i<count;i++){
      for(let j=0;j<21;j++){
        const t=i*2.4+j*1.22,r=i?.3+.45*Math.sqrt(i)*range(.83,1.18):0;
        const u=r*cos(t),v=r*sin(t)*.64;
        const X=x+u*cos(a)-v*sin(a),Z=z+u*sin(a)+v*cos(a);
        const R=i?range(.125,.272):.28;
        if(land.heightAt(X,Z)>-.13||disks.some(d=>(d.x-X)**2+(d.z-Z)**2<((R+d.r)*1.04)**2))continue;
        const tint=palette([0x438540,0x568632,0x619b44,0x3d773c,0x8e9b40,0x447d54,0x749139]);
        const y=pad(X,Z,R,range(0,tau),tint);
        if(!i||i%8===3)lily(X,y+.014,Z,range(.8,1.23),pink);
        if(i%6===2)duckweed(X+.32,Z+.07,range(.72,1.16));
        disks.push({x:X,z:Z,r:R});
        break;
      }
    }
  }

  // Flag irises have three pendent falls with a gold signal stripe, three
  // upright standards and long, straight sword leaves in flattened fans.
  function iris(x,y,z,s,a,blue){
    const travel=.18;
    spindle(x,y,z,0,0,s,[[-.08,.014,0x38451a],[.72,.006,0x739336],[.76,.021,0x5c7f22]],5,travel);
    const h=y+.76*s,anchor=s*travel*.76**2;
    const flag=(angle,sections)=>blade(x,h,z,angle,s,sections,petal,anchor);
    const fall=blue?0x8a59c9:0xf7b51c,edge=blue?0xe8c7ff:0xffed57;
    for(let i=0;i<3;i++){
      const angle=a+tau*i/3;
      flag(angle,[[0,0,.011,0xf5bb26],[.052,.024,.027,edge],[.084,.012,.039,fall],[.1,-.035,.036,fall],[.092,-.057,.015,edge]]);
      flag(angle,[[.001,.004,.003,0xefa624],[.052,.036,.008,0xffe947],[.08,.032,.001,0xffb014]]);
      flag(angle+PI,[[.007,0,.009,fall],[.035,.062,.027,edge],[.027,.105,.003,edge]]);
    }
    for(let i=0;i<6;i++){
      blade(x,y,z,a+PI*(i%2)+range(-.32,.32),s*range(.74,1.2),
        [[0,-.07,.016,0x1d3813],[.075,.34,.029,0x41682a],[range(.12,.27),.66,.001,0x7aaa45]],sword);
    }
  }

  function rush(x,y,z,s,cat){
    const leaves=cat?10:14;
    const hue=palette([0x5d8123,0x406f39,0x7b8f27,0x548447]);
    for(let i=0;i<leaves;i++){
      const a=2.4*i+random(),r=range(.15,.49);
      const w=cat?.018:.009;
      const stem=cat?s:s*.55;
      blade(x,y,z,a,stem*range(.62,1.14),[
        [0,-.08,w,0x372d19],[r*.17,.51,w*1.26,hue],[r*.46,.8,w*.84,hue],
        [r*.74,.992-r*.18,w*.52,hue],[r,1.24-r*.61,.0006,random()<.3?0xc9a355:0x99ae44]
      ],reed);
    }
    if(cat){
      const angle=random()*tau;
      spindle(x,y,z,.09*cos(angle),.09*sin(angle),s,[
        [-.08,.013,0x3f421a],[1.12,.009,0x96953a],[1.14,.024,0x512716],
        [1.27,.027,0x7e4627],[1.31,.024,0x985d34],[1.325,.006,0xb68d4d],[1.44,.001,0xe1bd72]
      ],7,.108);
    }
  }

  // Damp cobbles with a ragged, cushion-like cap of moss above the splash line.
  const stones=[];
  const stone=ground?.maps?new T.MeshStandardMaterial({
    vertexColors:true,map:ground.maps[4],normalMap:ground.maps[5],
    normalScale:new T.Vector2(.72,.72),roughness:.91,color:new T.Color(2.53,2.69,2.87)
  }):new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  function stoneBed(name){
    for(const [x,z,s] of stones)cobble(x,z,s);
    bed(name,stone);
    stones.length=0;
  }
  function cobble(x,z,s){
    const base=land.heightAt(x,z)-.05;
    if(base+s*.57<.05)return;
    const segments=11,cap=palette([0x647443,0x626e3b,0x747f48]);
    const axis=range(.57,.91);
    let prev;
    for(const [radius,rise] of [[.74,-.54],[1,.08],[.9,.34],[.62,.55],[.31,.62],[.001,.65]]){
      const next=P.length/3;
      for(let i=0;i<segments;i++){
        const a=tau*i/segments,r=radius*s*range(.86,1.12);
        const y=base+s*(rise+radius*.091*sin(a*3)+range(-.025,.025));
        const moss=rise+sin(a*3)*.14+random()*.26>.59&&y>.07;
        const c=moss?cap:y<.09?0x343431:palette([0x67645b,0x767168,0x625a52]);
        point(x+r*cos(a),y,z+r*axis*sin(a),c,range(.52,1.21));
        if(prev!==undefined){
          const j=(i+1)%segments;
          panel(prev+i,next+i,prev+j,next+j);
        }
      }
      prev=next;
    }
    // Thin curls of ground moss cling to the rough top of the damp stones.
    for(let j=0;j<34;j++){
      const a=2.4*j,r=.4*Math.abs(sin(j*.51))*s;
      const X=x+cos(a)*r,Z=z+sin(a)*r*axis;
      const Y=base+s*.67-r*.19;
      if(Y<.08)continue;
      const b=point(X-.025*s,Y-.062*s,Z,0x424723);
      point(X+.028*s,Y-.078*s,Z-.024*s,cap);
      point(X+cos(a)*.06*s,Y+s*(.048+.06*cos(j)),Z+sin(a)*.055*s,0x81904d);
      I.push(b,b+1,b+2);
    }
  }

  // Each planting is laid along its own short section of bank. The signed
  // perpendicular points into the water, allowing the bulrushes to stand
  // in the shallows and the flower crowns to sit at the edge.
  function bank(x,z,a,blue){
    function along(u,v){
      const X=x+cos(a)*u-sin(a)*v,Z=z+sin(a)*u+cos(a)*v;
      return [X,land.heightAt(X,Z)-.034,Z];
    }
    for(const [u,v,r] of [[-2.6,-.24,.73],[-2.06,.03,.41],[-1.79,-.13,.29],[1.92,-.23,.48],[2.37,-.03,.32]]){
      const [X,,Z]=along(u,v);
      stones.push([X,Z,r]);
    }
    for(let i=0;i<17;i++){
      const [X,Y,Z]=along(range(-1.79,1.05),range(.08,.84));
      if(Y<-.64||Y>.44)continue;
      rush(X,Y,Z,range(.81,1.39),i%3!==2);
    }
    for(let i=0;i<10;i++){
      const [X,Y,Z]=along(range(.72,1.89),range(-.36,.24));
      if(Y<-.35||Y>.56)continue;
      iris(X,Y,Z,range(.83,1.41),a+random(),blue);
    }
  }

  // The landing faces upstream. Leave open water down the centre for the
  // dory, the reflection of the moon and the bridge silhouette.
  pool(-9.58,102.45,-.86,19,true);
  pool(-12.32,99.34,.41,15,false);
  pool(-13.33,105.98,1.44,12,false);
  pool(-16.45,96.48,.74,9,true);
  bank(-17.33,99.6,-1.95,true);
  bank(-15.28,110.8,-1.72,false);
  bank(-13.68,129.6,-1.42,true);
  pool(-10.91,127.53,1.33,17,true);
  bed('Landing · water lilies and yellow flags');

  bank(-35.14,60,-1.83,false);
  bank(-36.94,44,-1.68,true);
  bank(-37.96,24,-1.55,false);
  pool(-31.45,62,.72,19,false);
  pool(-33.04,42,1.24,17,true);
  pool(-34.73,23,1.8,11,false);
  bed('Stonebridge · west bank');
  bank(30.04,40,1.24,true);
  bank(27.02,30,1.19,false);
  bank(34.18,63,1.39,true);
  pool(24.8,36.4,1.13,25,false);
  pool(28.9,41.3,1.21,9,true);
  pool(31.18,64.72,1.29,18,true);
  bed('Stonebridge · east bank');

  bank(46.29,80,1.26,false);
  bank(49.17,99,1.44,true);
  pool(43.6,83.8,1.16,13,true);
  pool(45.06,97,1.5,10,false);
  bank(48.6,135,1.94,false);
  pool(44.35,136,1.92,14,false);
  bed('Mill bend · reed beds');

  bank(-40.42,-34,-1.71,true);
  pool(-37.36,-32,1.19,12,false);
  bank(15.3,-25,1.51,false);
  pool(11.89,-26,.92,19,true);
  bed('Keep · backwater');
  stoneBed('River · mossy stones');

  bank(-60.43,-266.96,-1.68,true);
  bank(-71.07,-268.16,2.72,false);
  pool(-62.71,-280.4,.29,23,false);
  pool(-58.56,-270,1.36,18,true);
  bank(38.74,-259.94,2.58,false);
  pool(33.7,-263,.58,17,false);
  bed('Mirror Lake · river mouth');

  bank(-227.79,-419.16,-1.69,false);
  bank(-214.45,-430.63,-.95,true);
  pool(-223.5,-418,.13,22,true);
  pool(-216,-424,-.38,21,false);
  bank(-270,-390,-1.26,false);
  pool(-266.8,-389,1.31,12,true);
  bed('Mirror Lake · western shallows');

  bank(153.6,-300.22,2.5,true);
  pool(145.65,-302,.56,19,false);
  bank(132.18,-289.77,2.81,false);
  pool(129.56,-294.07,.51,16,true);
  bed('Mirror Lake · eastern shore');
  stoneBed('Mirror Lake · mossy stones');

  // Leave broad gaps between colonies and give each drinking approach
  // room for an animal's shoulders as well as its muzzle at the water.
  function plantPond(pond){
    seed=pond.seed^0x9b572a3;
    const {edge,level,drinks}=pond;
    const clear=(x,z)=>drinks.every(d=>{
      const u=x-d.x,v=z-d.z,dx=d.edgeX-d.x,dz=d.edgeZ-d.z;
      const along=Math.max(0,Math.min(1,(u*dx+v*dz)/(dx*dx+dz*dz||1)));
      return (u-along*dx)**2+(v-along*dz)**2>.92**2;
    });
    const sites=[],roots=[];
    const count=2+Math.floor(random()*2.65);
    const flags=random()<.55,blue=random()<.42;
    for(let t=0;t<24&&sites.length<count;t++){
      const i=Math.floor(random()*edge.length),p=edge[i];
      if(!clear(p.x,p.z)||sites.some(q=>(q.x-p.x)**2+(q.z-p.z)**2<2.4**2))continue;
      sites.push(p);
      const n=Math.floor(range(9,18)),tall=range(.21,.64);
      let flowers=flags&&sites.length===1?Math.floor(range(1,4)):0;
      for(let j=0,planted=0;j<n*3&&planted<n;j++){
        const q=edge[(i+Math.round(range(-4,4))+edge.length)%edge.length];
        const x=q.x+range(-.52,.52),z=q.z+range(-.52,.52),y=land.heightAt(x,z);
        if(y<level-.19||y>level+.16||!clear(x,z))continue;
        if(roots.some(r=>(x-r.x)**2+(z-r.z)**2<.19**2))continue;
        if(flowers&&y>level-.034){
          iris(x,y-.02,z,range(.75,1.1),random()*tau,blue);
          flowers--;
        }else rush(x,y-.02,z,range(.74,1.16),random()<tall);
        roots.push({x,z});planted++;
      }
    }
    // In some coves a handful of pads shelter beside the rushes. Test
    // the whole leaf against the sloping bed, even on a scalloped shore.
    if(sites.length&&random()<.62){
      const p=sites[0],pads=[],limit=Math.floor(range(4,8));
      const a=Math.atan2(pond.z-p.z,pond.x-p.x),c=cos(a),s=sin(a);
      for(let j=0;j<48&&pads.length<limit;j++){
        const u=range(.56,1.48),v=range(-.89,.89);
        const x=p.x+c*u-s*v,z=p.z+s*u+c*v,r=range(.106,.208);
        if(land.heightAt(x,z)>level-.105||!clear(x,z))continue;
        if(pads.some(q=>(x-q.x)**2+(z-q.z)**2<((r+q.r)*1.12)**2))continue;
        let wet=true;
        for(let k=0;k<8;k++){
          const b=k*PI*.25;
          if(land.heightAt(x+cos(b)*r*1.2,z+sin(b)*r*1.2)>level-.025){wet=false;break;}
        }
        if(!wet)continue;
        const y=pad(x,z,r,random()*tau,palette([0x558138,0x467444,0x84963b,0x538e42]),level);
        if(!pads.length)lily(x,y+.014,z,.86,random()<.34);
        pads.push({x,z,r});
      }
    }
    if(P.length)return bed('Pond · rushes and floating leaves');
  }
  // One draw per nearby patch. Build at most one new bed each frame and
  // keep it cached a little beyond the fade distance during a fly-by.
  const ponds=(land.ponds||[]).map(pond=>({pond,mesh:null}));
  return {update(camera){
    const reach=198*foliageUniforms.elderReach.value;
    let nearest,best=(reach+15)**2;
    const eye=camera.position;
    for(const site of ponds){
      const {pond,mesh}=site;
      const d2=(pond.x-eye.x)**2+(pond.z-eye.z)**2+(pond.level-eye.y)**2;
      if(mesh&&d2>(reach+70)**2){
        scene.remove(mesh);beds.splice(beds.indexOf(mesh),1);
        mesh.geometry.dispose();site.mesh=null;
      }else if(!mesh&&!site.bare&&d2<best){nearest=site;best=d2;}
    }
    if(nearest){
      nearest.mesh=plantPond(nearest.pond);
      nearest.bare=!nearest.mesh;
    }
    for(const m of beds){
      const {center,radius}=m.geometry.boundingSphere;
      const distance=m.material===mat?reach:199;
      m.visible=center.distanceToSquared(camera.position)<(radius+distance)**2;
    }
  }};
}
