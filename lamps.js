import * as T from 'three';

export const afterDark={value:0};

// Every lamp is listed in all five-metre squares reached by its light.
// One texel per cell gives a span of (position, inverse radius squared)
// and (power, moving light index) pairs. No averaging of opposing sources.
// Both renderers read exactly the same table, including in reflections.
const side=512,metres=2560/side;
const bins=new Map();
let texture=null,count=0,movingCount=0;
export const movingWicks=new Float32Array(4*4);

function register([x,y,z],power,radius,index=-1,travel=0){
  if(texture)throw Error('Lamp registered after the light grid was built');
  const reach=radius+travel;
  const cell=v=>Math.floor(v/metres+side*.5);
  const lamp=[x,y,z,1/(radius*radius),power,index,0,0];
  for(let j=Math.max(0,cell(z-reach));j<=Math.min(side-1,cell(z+reach));j++)
  for(let i=Math.max(0,cell(x-reach));i<=Math.min(side-1,cell(x+reach));i++){
    const dx=Math.max(0,Math.abs((i+.5-side*.5)*metres-x)-.5*metres);
    const dz=Math.max(0,Math.abs((j+.5-side*.5)*metres-z)-.5*metres);
    if(dx*dx+dz*dz>reach*reach)continue;
    const id=j*side+i;
    if(!bins.has(id))bins.set(id,[]);
    bins.get(id).push(lamp);
    count++;
  }
}

// The moving source can reach every cell inside its travel envelope.
// Only its current world position needs uploading each frame.
export function movingLamp(anchor,power,radius,travel){
  if(movingCount>=movingWicks.length/4)throw Error('Too many moving lanterns');
  const id=movingCount++;
  register(anchor,power,radius,id,travel);
  return position=>position.toArray(movingWicks,id*4);
}

export function lightGrid(){
  if(texture)return texture;
  const rows=side+Math.ceil(2*count/side);
  const data=new Float32Array(side*rows*4);
  let address=side*side;
  for(const [cell,lights] of bins){
    data[cell*4]=address;data[cell*4+1]=lights.length;
    for(const lamp of lights){
      data.set(lamp,address*4);
      address+=2;
    }
  }
  bins.clear();
  texture=new T.DataTexture(data,side,rows,T.RGBAFormat,T.FloatType);
  texture.name='Local light lists';
  texture.minFilter=texture.magFilter=T.NearestFilter;
  texture.needsUpdate=true;
  return texture;
}

const localIllumination=`
uniform highp sampler2D localGrid;
uniform float townNight;
uniform vec4 movingWicks[${movingWicks.length/4}];
// Evaluate each source against the final per-pixel normal. Compress the
// incoming energy before shading, so bright pools keep their relief.
vec3 localLighting(vec3 p,vec3 n,vec3 albedo,float rough){
  if(townNight<.003||any(greaterThanEqual(abs(p.xz),vec2(1280.)))){return vec3(0.);}
  int side=textureSize(localGrid,0).x;
  ivec2 cell=ivec2((p.xz/2560.+.5)*float(side));
  ivec2 span=ivec2(texelFetch(localGrid,cell,0).xy);
  if(span.y==0){return vec3(0.);}
  vec3 V=normalize(cameraPosition-p);
  float nv=max(.04,dot(n,V));
  float r=clamp(rough,.43,1.);
  float a2=r*r*r*r;
  float k=.125*(1.+r)*(1.+r);
  float flux=0.;
  float diffuse=0.;
  float spec=0.;
  for(int i=0;i<span.y;i++){
    int address=span.x+i*2;
    ivec2 texel=ivec2(address%side,address/side);
    vec4 source=texelFetch(localGrid,texel,0);
    vec3 L=source.xyz-p;
    vec4 info=texelFetch(localGrid,texel+ivec2(1,0),0);
    if(info.y>=0.){L=movingWicks[int(info.y)].xyz-p;}
    float d2=dot(L,L);
    float t=d2*source.w;
    if(t>=1.){continue;}
    L*=inversesqrt(max(.001,d2));
    float gain=info.x*(1.-t)*(1.-t)/(1.+10.*t);
    float nl=clamp(dot(n,L),0.,1.);
    flux+=gain;
    diffuse+=gain*(.095+1.24*nl);
    if(nl>0.&&r<.99){
      vec3 h=normalize(V+L);
      float nh=clamp(dot(n,h),0.,1.);
      float d=1.+(a2-1.)*nh*nh;
      float visibility=.25/(mix(nv,1.,k)*mix(nl,1.,k));
      float fresnel=.037+.963*pow(1.-clamp(dot(V,h),0.,1.),5.);
      spec+=gain*nl*min(.24,fresnel*visibility*a2/(d*d));
    }
  }
  float strength=3.5*townNight/(1.+1.38*flux*townNight);
  vec3 glint=min(vec3(spec),(.008+.68*albedo)*flux);
  return vec3(1.,.405,.115)*strength*(albedo*diffuse+glint);
}
`;

export function lightField(mat){
  const original=mat.onBeforeCompile;
  const key=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+'-lamplit';
  mat.onBeforeCompile=function(shader,renderer){
    original.call(this,shader,renderer);
    shader.uniforms.localGrid={value:lightGrid()};
    shader.uniforms.movingWicks={value:movingWicks};
    shader.uniforms.townNight=afterDark;
    shader.fragmentShader=localIllumination+shader.fragmentShader
      .replace('#include <opaque_fragment>',`
        if(townNight>.003){
          vec3 worldPt=(vec4(-vViewPosition,0.)*viewMatrix).xyz+cameraPosition;
          vec3 mappedN=inverseTransformDirection(normal,viewMatrix);
          #ifdef STANDARD
            float localRoughness=roughnessFactor;
          #else
            float localRoughness=1.;
          #endif
          outgoingLight+=localLighting(worldPt,mappedN,diffuseColor.rgb,localRoughness);
        }
        #include <opaque_fragment>`);
  };
}

// As in gpuEffects, test the halo centre against the ground on both sides
// of the bounce. An oblique projection can otherwise expose part of a
// point sprite even when the lamp itself is behind a steep bank.
const reflectionPath=`
uniform highp sampler2D bankHeight;
uniform float mirrorLevel;
float reflectedLamp(vec3 light){
  vec3 ray=light-cameraPosition;
  if(light.y<=mirrorLevel||cameraPosition.y>=mirrorLevel)return 0.;
  float crossing=(mirrorLevel-cameraPosition.y)/ray.y;
  float steps=clamp(ceil(length(ray.xz)*.5),2.,96.);
  float clearance=1.;
  for(float i=0.;i<steps;i+=1.){
    vec3 p=cameraPosition+ray*(i==0.?crossing:i/steps);
    vec2 grid=clamp(p.xz*.8+1024.,0.,2048.);
    ivec2 k=min(ivec2(grid),ivec2(2047));
    vec2 f=grid-vec2(k);
    float a=texelFetch(bankHeight,k,0).r,b=texelFetch(bankHeight,k+ivec2(1,0),0).r;
    float c=texelFetch(bankHeight,k+ivec2(0,1),0).r,d=texelFetch(bankHeight,k+ivec2(1),0).r;
    float h=mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
    clearance=min(clearance,mirrorLevel+abs(p.y-mirrorLevel)-h);
    if(clearance<-.08)return 0.;
  }
  return smoothstep(-.08,.16,clearance);
}
`;
export function lamps(scene){
  const coords=[], sizes=[], windows=[];
  function halo(position,size,windowGlow=0){
    coords.push(...position);
    sizes.push(size);
    windows.push(windowGlow);
  }
  function source([x,y,z],power,radius,size=0,windowGlow=0){
    if(size>0||windowGlow>0)halo([x,y,z],size,windowGlow);
    register([x,y,z],power,radius);
  }
  function finish(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(coords,3));
    g.setAttribute('radius',new T.Float32BufferAttribute(sizes,1));
    g.setAttribute('windowGlow',new T.Float32BufferAttribute(windows,1));
    const m=new T.PointsMaterial({size:1,transparent:true,blending:T.AdditiveBlending,
      color:0xff9f48,depthWrite:false,fog:false,opacity:.63});
    m.onBeforeCompile=s=>{
      s.vertexShader=reflectionPath+'attribute float radius,windowGlow;uniform float mist;varying float lampPhase;varying vec3 lampProfile;\n'+s.vertexShader
        .replace('#include <project_vertex>',`
          #include <project_vertex>
          float d=length(mvPosition.xyz);
          bool pane=windowGlow>0.;
          lampPhase=dot(position,vec3(1.18,.41,3.96));
          float pull=pane?.03:mix(.34,.48,smoothstep(23.,85.,d));
          mvPosition.xyz*=max(.55,1.-pull/max(.01,d));
          gl_Position=projectionMatrix*mvPosition;`)
        .replace('gl_PointSize = size;', 'gl_PointSize = size * radius;')
        .replace('#include <logdepthbuf_vertex>',`
          // Crossfade to a screen-sized flame before the wick becomes subpixel.
          float farGlow=pane?smoothstep(80.,188.,d):smoothstep(28.,105.,d);
          float diameter=(pane?16.:38.*clamp(.9+.026*(radius-5.),.82,1.13))
            *clamp(scale/540.,.74,2.6)*mix(1.,.79,smoothstep(400.,1250.,d));
          float closeGain=pane?0.:(1.-farGlow)*mix(.28,1.,smoothstep(3.,28.,d));
          float power=pane?.46*windowGlow*mix(1.,.3,smoothstep(320.,960.,d)):1.;
          float reach=exp(-.19*d*d*mist*mist)*(1.-smoothstep(1050.,2100.,d));
          gl_PointSize=max(clamp(gl_PointSize,4.,420.),diameter);
          lampProfile=vec3(closeGain,farGlow*power*reach,gl_PointSize/diameter);
          if(mirrorLevel>=0.&&gl_Position.w>0.&&closeGain+lampProfile.y>.0001){
            lampProfile.xy*=reflectedLamp((modelMatrix*vec4(position,1.)).xyz);
          }
          if(lampProfile.x+lampProfile.y<.0001)gl_Position=vec4(3.,3.,0.,1.);
          #include <logdepthbuf_vertex>`);
      s.uniforms.lampTime=time;
      s.uniforms.mist=mist;
      s.uniforms.bankHeight=bankHeight;
      s.uniforms.mirrorLevel=mirrorLevel;
      s.fragmentShader='uniform float lampTime;varying float lampPhase;varying vec3 lampProfile;\n'+s.fragmentShader
        .replace('#include <map_particle_fragment>',`
          float r=2.*length(gl_PointCoord-.5);
          float shimmer=.97+.035*sin(lampPhase+lampTime*6.24)+.025*sin(11.2*lampTime);
          if(r>=1.)discard;
          float soft=max(0.,exp(-5.5*r)-.0041)+.68*exp(-94.*r*r);
          float rr=r*r*lampProfile.z*lampProfile.z;
          vec3 flame=vec3(5.6,2.32,.7)*exp(-116.*rr)
            +vec3(.65,.19,.035)*exp(-20.*rr)
            +vec3(.088,.023,.006)*max(0.,exp(-4.7*rr)-.0091);
          diffuseColor.rgb=shimmer*(diffuseColor.rgb*soft*lampProfile.x+flame*lampProfile.y);`);
    };
    const time={value:0},mist={value:0};
    const bankHeight={value:null},mirrorLevel={value:-1};
    const batch=new T.Points(g,m);batch.name='Lantern halos';scene.add(batch);
    batch.onBeforeRender=(_,world,camera)=>{
      mist.value=world.fog?.density??0;
      const view=camera.userData;
      mirrorLevel.value=view.waterReflection?view.waterLevel:-1;
      if(view.waterReflection)bankHeight.value=view.heightMap;
    };
    return (t,night)=>{
      time.value=t;
      m.opacity=.63*night;
      batch.visible=night>0;
    };
  }
  return {source,halo,finish};
}
