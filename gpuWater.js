// Use the same six periodic wave octaves and seed as water.js. RG stores
// signed slopes and B stores the local crest height. Averaging squared slope
// in A lets the shader recover detail lost to filtering for specular light.
export function gpuWaves(device){
  const side=512;
  const field=new Float32Array(side*side);
  let seed=251;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;
  for(let octave=4;octave<=128;octave*=2){
    const noise=Float32Array.from({length:octave*octave},()=>random()-.5);
    const gain=Math.pow(octave/4,-.84);
    for(let j=0;j<side;j++)for(let i=0;i<side;i++){
      let x=i*octave/side,z=j*octave/side;
      const a=x|0,b=z|0,c=(a+1)%octave,d=(b+1)%octave;
      x-=a;z-=b;x=x*x*(3-2*x);z=z*z*(3-2*z);
      const lo=noise[b*octave+a]*(1-x)+noise[b*octave+c]*x;
      const hi=noise[d*octave+a]*(1-x)+noise[d*octave+c]*x;
      field[j*side+i]+=((1-z)*lo+z*hi)*gain;
    }
  }
  const limit=x=>Math.min(255,Math.max(0,x));
  let bytes=new Uint8Array(side*side*4);
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    const k=i+j*side;
    const dx=field[(i+1)%side+j*side]-field[(i+side-1)%side+j*side];
    const dz=field[i+(j+1)%side*side]-field[i+(j+side-1)%side*side];
    bytes[k*4]=limit(127+dx*1860);
    bytes[k*4+1]=limit(127+dz*1860);
    bytes[k*4+2]=limit(127+field[k]*150);
    bytes[k*4+3]=Math.round(((bytes[k*4]-127.5)**2+(bytes[k*4+1]-127.5)**2)*2/255);
  }
  const texture=device.createTexture({
    label:'River swell, capillary waves and unresolved slope',
    size:[side,side],format:'rgba8unorm',mipLevelCount:1+Math.log2(side),
    usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST
  });
  for(let n=side,mipLevel=0;n>=1;n>>=1,mipLevel++){
    device.queue.writeTexture({texture,mipLevel},bytes,{bytesPerRow:4*n},[n,n]);
    if(n===1)break;
    const sub=new Uint8Array(n*n);
    for(let j=0;j<n/2;j++)for(let i=0;i<n/2;i++){
      const a=(2*j*n+2*i)*4,b=a+4*n;
      for(let k=0;k<4;k++)sub[4*(j*n/2+i)+k]=(bytes[a+k]+bytes[a+4+k]+bytes[b+k]+bytes[b+4+k]+2)>>2;
    }
    bytes=sub;
  }
  return texture;
}

// Both the water composite and transparent particles need the same
// ray/plane intersection, including the surveyed shape of each pond.
export const waterSurfaceWGSL=`
struct Water { pools:array<vec4f,16>, drops:array<vec4f,8>, cells:array<vec4u,32>, solar:vec4f }
struct SurfaceHit { level:f32, slot:i32 }
fn waterSurface(world:vec3f,d:vec3f)->SurfaceHit{
  var surface=SurfaceHit(0.,0);
  for(var j=0;j<16;j++){
    let b=water.pools[j];
    if(b.w==0.){break;}
    if(g.eye.y>b.y&&world.y<b.y&&b.y>surface.level){
      let hit=g.eye.xz+d.xz*((b.y-g.eye.y)/d.y);
      // A hillside dropping away behind the bank must not become a pond.
      let cell=vec2i(floor(hit*.8))-vec2i(b.xz);
      if(all(cell>=vec2i(0))&&all(cell<vec2i(16))){
        let bit=cell.x+16*cell.y;
        let row=water.cells[2*j+(bit>>7u)][(bit>>5u)&3];
        if((row&(1u<<u32(bit&31)))!=0u){surface=SurfaceHit(b.y,i32(b.w)-1);}
      }
    }
  }
  return surface;
}
`;

export const waterWGSL=`
// Project adjacent pixel rays onto this particular water plane. Hardware
// screen derivatives cross banks, leaves and posts in this deferred pass,
// so derive the footprint analytically before sampling individual octaves.
fn surfaceFootprint(point:vec3f,dir:vec3f)->mat2x2f{
  let w=(g.vp*vec4f(point,1.)).w;
  let dx=(g.invVP[0].xyz-g.invVP[0].w*point)*(2.*w/g.size.x);
  let dy=(g.invVP[1].xyz-g.invVP[1].w*point)*(-2.*w/g.size.y);
  let planar=dir.xz/max(.0001,-dir.y);
  return mat2x2f(dx.xz+planar*dx.y,dy.xz+planar*dy.y);
}
fn waveLayer(uv:vec2f,footprint:mat2x2f)->vec4f{
  let v=textureSampleGrad(waves,repeatS,uv,footprint[0],footprint[1]);
  let slope=v.rg-.5;
  return vec4f(slope,v.b-.5,max(0.,v.a*.5-dot(slope,slope)));
}
fn drinkingRings(point:vec3f)->vec2f{
  var gradient=vec2f(0.);
  for(var i=0;i<8;i++){
    let drop=water.drops[i];
    let age=drop.w;
    if(age<=0.||abs(drop.z-point.y)>.07){continue;}
    let delta=point.xz-drop.xy;
    let r=max(.001,length(delta));
    let crest=r-.58*age;
    let envelope=exp(-33.*crest*crest-1.4*r)*smoothstep(0.,.17,age)*(1.-smoothstep(1.3,2.36,age));
    gradient+=delta/r*sin(62.*crest)*envelope;
  }
  return gradient;
}
// Broaden half-vector highlights at long range, preserving energy as
// increasingly small waves fall below the ground sample distance.
fn waterHighlight(cosine:f32,power:f32,variance:f32)->f32{
  let width=1.+power*variance;
  return pow(clamp(cosine,0.,1.),power/width)/width;
}
fn traceWater(point:vec3f,ray:vec3f,sky:vec3f)->vec3f{
  if(ray.y<.003||distance(point,g.eye.xyz)>185.){return sky;}
  var travel=.095;
  for(var i=0;i<21;i++){
    let check=point+ray*travel;
    let q=g.vp*vec4f(check,1.);
    if(q.w<=0.){break;}
    let uv=q.xy/q.w*vec2f(.5,-.5)+.5;
    let margin=max(abs(uv.x-.5),abs(uv.y-.5));
    if(margin>.498){break;}
    let pixel=vec2i(uv*g.size.xy);
    if(textureLoad(depth,pixel,0)>q.z/q.w){
      let via=posAt(pixel);
      let miss=distance(via,check)/(.11+.245*travel);
      if(via.y>point.y+.015&&miss<1.){
        let weight=(1.-smoothstep(.4,.498,margin))*(1.-smoothstep(.66,1.,miss));
        let reflected=textureSampleLevel(sceneColour,repeatS,uv,0.).rgb;
        return mix(sky,reflected,weight);
      }
    }
    travel=travel*1.28+.075;
  }
  return sky;
}

fn liquid(point:vec3f,d:vec3f,bed:vec3f,h:f32,slot:i32)->vec3f{
  let pond=point.y>.05;
  let p=point.xz;
  let t=g.eye.w;
  let eye= -d;
  let footprint=surfaceFootprint(point,d);
  let rings=drinkingRings(point);
  let gold=g.wind.x;
  let night=g.sun.w;
  let moon=g.moon.xyz;
  let noon=g.key.w-12.;
  let arc=cos(noon*.261799388);
  let solarY=sin(arc*(.766+.259*arc*arc));
  let sunlight=smoothstep(-.034,.102,solarY);
  let moonlight=smoothstep(.71,1.,night)*smoothstep(0.,.15,moon.y);
  var a:vec4f;
  var b:vec4f;
  var swell=vec4f(0.);
  var capillary:vec4f;
  var slope:vec2f;
  var variance:f32;
  if(pond){
    let reach=mat2x2f(.113,0.,0.,.226);
    let wind=mat2x2f(0.,.071,.071,0.);
    a=waveLayer(reach*p-t*vec2f(.017,.024),reach*footprint);
    b=waveLayer(wind*p+t*vec2f(.008,.016),wind*footprint);
    capillary=waveLayer(p*.42-t*vec2f(.019,-.021),footprint*.42);
    slope=(a.xy+b.yx*.83+capillary.xy*.46+1.63*rings)*vec2f(.125,.132);
    variance=(a.w+.689*b.w+.212*capillary.w)*.00826;
  }else{
    let reach=mat2x2f(.046,0.,0.,.083);
    let wind=mat2x2f(.89,.46,-.46,.89)*.028;
    let crosswind=mat2x2f(0.,.21,.21,0.);
    a=waveLayer(reach*p-t*vec2f(.018,.023),reach*footprint);
    b=waveLayer(wind*p+t*vec2f(.012,-.013),wind*footprint);
    swell=waveLayer(p*.005-t*vec2f(.006,.002),footprint*.005);
    capillary=waveLayer(crosswind*p-t*vec2f(.034,.05),crosswind*footprint);
    slope=(a.xy+b.xy+capillary.yx*.54+swell.xy*.68+1.4*rings)*vec2f(.189,.167);
    variance=(a.w+b.w+.292*capillary.w+.462*swell.w)*.0159;
  }
  slope*=1.-smoothstep(.38,2.7,distance(g.eye.xyz,point)/g.size.y);
  let normal=normalize(vec3f(slope.x,1.,slope.y));
  let grazing=1.-clamp(dot(eye,normal),0.,1.);
  // The river keeps its own full mirror even when a pond enters the view.
  // Only distant ponds and the high overview use the screen-space trace.
  var weight=select(0.,1.,g.moon.w>=0.);
  if(pond){weight=select(0.,g.ponds[1+slot],slot>0);}
  var reflection=vec3f(0.);
  if(weight<1.){
    // Restrict the projected fallback warp near the horizon. Looking into
    // a locally back-facing wave should still sample the far bank.
    let undisturbed=vec3f(d.x,-d.y,d.z);
    let viewRay=mix(undisturbed,reflect(d,normal),.28+.48*smoothstep(.04,.52,eye.y));
    let ray=normalize(vec3f(viewRay.x,max(.004,viewRay.y),viewRay.z));
    var environment=skyRadiance(ray);
    if(pond){
      let glade=mix(vec3f(.41,.62,.79),vec3f(.096,.263,.44),eye.y);
      let trees=mix(glade,vec3f(.091,.155,.077),.79*smoothstep(.44,.99,grazing));
      environment=mix(environment,trees*mix(vec3f(1.),vec3f(1.19,.79,.54),gold)*
         mix(vec3f(1.),vec3f(.04,.072,.144),night),.52);
    }else{
      let low=1.-smoothstep(.018,.27,ray.y);
      let indirect=vec3f(.098,.153,.18)*g.sky.rgb;
      let horizon=mix(indirect,.035*environment,night)+environment*.105;
      environment=mix(environment,horizon,low);
    }
    reflection=traceWater(point,ray,environment);
  }
  if(weight>0.){reflection=mix(reflection,planarReflection(point,slope,slot),weight);}
  let shadow=shadeAt(point);
  let glint=dot(normal,normalize(eye+g.sun.xyz));
  let sparkle=dot(normal,normalize(eye+moon));
  let dep=max(0.,h);
  if(pond){
    // Sheltered ponds have no breaker foam. Preserve the actual soil and
    // submerged reeds under the thin film of water at an irregular bank.
    let fresnel=.12+.85*pow(grazing,3.4);
    let light=mix(.52,1.,shadow);
    let depthToBed=max(0.,dep+.056*a.z+.038*b.z);
    let attenuation=smoothstep(.02,.76,depthToBed);
    var pool=mix(vec3f(.166,.232,.115),vec3f(.011,.097,.088),attenuation);
    pool*=light*(1.+.23*b.z+.16*a.z);
    pool*=mix(vec3f(1.),vec3f(.065,.112,.217),night);
    var colour=mix(pool,reflection,fresnel);
    colour+=vec3f(1.,.91,.72)*light*(1.-night)*smoothstep(.01,.18,solarY)*
      (3.9*waterHighlight(glint,1360.,variance)+.31*waterHighlight(glint,154.,variance));
    colour+=vec3f(.51,.74,1.)*light*night*smoothstep(.02,.13,moon.y)*waterHighlight(sparkle,851.,variance);
    let opacity=smoothstep(0.,.045,dep)*mix(.14+.78*fresnel,.992,1.-exp(-depthToBed*4.2));
    return mix(bed,haze(colour,point),opacity);
  }
  // The hydrographic depth comes from the point directly under the ray
  // intersection. A far-clipped background ray is not a depth measurement.
  let light=mix(1.,shadow,max(sunlight,moonlight));
  let deep=vec3f(.012,.071,.112);
  let cyan=vec3f(.014,.235,.247);
  var base=mix(cyan,deep,1.-exp(-dep*.187));
  base=mix(base,vec3f(.22,.315,.226),exp(-dep*1.05));
  base*=(1.+.115*a.z+.091*b.z+.107*swell.z)*(.45+.55*light);
  let crest=a.z+b.z+.5*swell.z;
  let runup=.21*sin(t*1.41+p.x*.27+crest*4.)+.56*crest;
  let foam=1.-smoothstep(.15,.86,dep+runup);
  let lace=smoothstep(.12,.38,.49*crest+capillary.z+.27*sin(t*1.85+dep*6.+5.*crest));
  let fresnel=.105+.86*pow(grazing,3.3);
  var day=mix(base,reflection,fresnel);
  day+=vec3f(1.,.85,.59)*light*sunlight*
      (3.4*waterHighlight(glint,1080.,variance)+.28*waterHighlight(glint,126.,variance));
  day=mix(day,vec3f(.73,.84,.79)*(.48+.52*light),foam*(.12+.85*lace));
  day*=mix(vec3f(1.),vec3f(1.,.8,.72),gold);
  var midnight=mix(base*vec3f(.068,.123,.235),reflection,.21+.75*pow(grazing,2.4));
  midnight+=vec3f(.55,.76,1.)*light*moonlight*
      (1.6*waterHighlight(sparkle,1320.,variance)+.102*waterHighlight(sparkle,195.,variance));
  midnight=mix(midnight,vec3f(.065,.122,.193)*(.4+.6*light),foam*(.09+.77*lace));
  return haze(mix(day,midnight,night),point);
}
`;
