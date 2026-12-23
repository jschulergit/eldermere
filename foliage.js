import * as T from 'three';

// Shared by every plant material, including the shadow and reflection passes.
// Animation time stops with the existing wind switch. Sun and wetness instead
// follow the solar clock, even when the user is scrubbing through the day.
export const foliageUniforms={
  elderClock:{value:0}, elderSun:{value:new T.Vector3()}, elderEye:{value:new T.Vector3()},
  elderDay:{value:1}, elderDew:{value:0}, elderReach:{value:1},
  elderCinema:{value:0},eddyField:{value:null},eddyMix:{value:0},
  animalEye:{value:new T.Vector4()}
};
const smooth=T.MathUtils.smoothstep;
export function updateFoliage(camera,light,hour,clock,quality,dt,cinema=false){
  const u=foliageUniforms;
  u.elderCinema.value=+cinema;
  u.elderClock.value=clock;
  u.elderSun.value.copy(light.solar);
  u.elderEye.value.copy(camera.position);
  u.elderDay.value=smooth(light.solar.y,-.018,.098);
  u.elderDew.value=smooth(hour,5.94,6.48)*(1-smooth(hour,7.75,10.65));
  const target=[.68,1,1.18][quality];
  u.elderReach.value=T.MathUtils.damp(u.elderReach.value,target,3.5,dt);
  if(Math.abs(u.elderReach.value-target)<.002)u.elderReach.value=target;
  return u.elderReach.value;
}

// A broad, travelling front, with a narrower trailing gust and small eddies.
// Metres in island coordinates keep every patch, species and LOD in phase.
export const windGLSL=`
uniform float elderClock;
uniform vec3 elderEye;
uniform float elderReach;
uniform float eddyMix;
uniform sampler2D eddyField;
vec2 elderWind(vec3 p){
  vec2 along=vec2(.935,.355);
  vec2 across=vec2(-along.y,along.x);
  float track=dot(p.xz,along);
  float crosswind=dot(p.xz,across);
  float front=track-6.7*elderClock+.36*p.y;
  float curve=1.05*sin(crosswind*.103+front*.039+elderClock*.13);
  float pulse=.66*sin(front*.183+curve)+.34*sin(front*.325-.67*curve+1.57);
  float gust=smoothstep(-.22,.86,pulse);
  float riffle=sin(track*1.97-crosswind*.79-elderClock*6.4+.48*p.y);
  float ripple=sin(crosswind*.46+front*.59+curve);
  float power=.14+gust*.95+.13*ripple+(.055+gust*.076)*riffle;
  vec2 velocity=along*power+across*(.09*ripple+.088*curve+.069*riffle);
  if(eddyMix>.0)velocity+=eddyMix*(texture2D(eddyField,(p.xz+.5)/128.).xy*2.-1.);
  return velocity;
}
`;

// All leaf materials are lit by the same single directional light. Reuse
// its shadow-filtered radiance after lights_fragment_begin, including on
// back faces where Lambert's directDiffuse has already gone to zero.
export const lightGLSL=`
uniform vec3 elderSun;
uniform float elderDay,elderDew;
vec3 elderScatter(vec3 lit,vec3 pigment,vec3 n,vec3 p,float mask,float wet,vec3 key){
  if(elderDay<=0. || (mask<=0. && wet<=0.))return lit;
  vec3 v=cameraPosition-p;
  float d2=max(dot(v,v),.001);
  v*=inversesqrt(d2);
  float toward=max(0.,dot(-v,elderSun));
  float lobe=toward*toward;
  lobe*=lobe;
  // Thin laminae transmit most when viewed against the light. Account
  // for double sided cards, pale petals and golden grain as well as leaves.
  float incidence=dot(n,elderSun);
  float through=clamp(-incidence*sign(dot(n,v)),0.,1.);
  float scatter=.101*through+(.082+.171*toward)*lobe;
  float green=smoothstep(-.04,.14,pigment.g-pigment.r);
  vec3 filterTint=mix(vec3(1.03,.96,.82),vec3(1.08,1.24,.55),green);
  vec3 sun=key*elderDay;
  lit+=sun*filterTint*pigment*(mask*scatter);
  if(elderDew>0. && wet>0. && d2<576.){
    // Anchor beads in the plant's undeformed coordinates, not screen UVs.
    // The moving normal changes the glint. A footprint filter widens flecks
    // as they approach one pixel and retires subpixel highlights smoothly.
    vec2 cell=vec2(p.x+.531*p.z,p.y-.726*p.z+.145*p.x)*22.;
    vec3 h=fract(floor(cell).xyx*vec3(.1031,.1030,.0973));
    h+=dot(h,h.yzx+33.33);
    h=fract((h.xxy+h.yzz)*h.zyx);
    vec2 dv=fract(cell)-.18-.64*h.xy;
    float aa=clamp(length(fwidth(cell))*.36,.016,.39);
    float r=.058+.065*h.y;
    float bead=1.-smoothstep(max(0.,r-aa),r+aa,length(dv));
    vec2 core=dv+r*vec2(.28,-.33);
    float lens=.16+.84*exp(-4.7*dot(core,core)/(r*r+aa*aa));
    float energy=bead*mix(lens,1.,smoothstep(.025,.11,aa))*min(1.,r*r/(aa*aa))*smoothstep(.68,.97,h.z);
    float catchSun=abs(dot(n,normalize(v+elderSun+vec3(.0,.002,.0))));
    float shine=catchSun*catchSun;
    shine*=shine;
    float dew=elderDew*wet*(1.-smoothstep(100.,576.,d2));
    vec3 reflected=mix(sun,vec3(sun.r),.58);
    lit+=reflected*dew*(energy*(.42+1.6*lobe+1.3*shine)+.026*shine*shine);
  }
  return lit;
}
#if NUM_DIR_LIGHTS > 0
  #define elderLeafLight(C,A,N,P,M,D) elderScatter(C,A,N,P,M,D,directLight.color)
#else
  #define elderLeafLight(C,A,N,P,M,D) C
#endif
`;

// A single plantFlex attribute packs displacement (metres), light transmission
// and dew retention. Transform displacements back into the local axes of
// the bed and, for instanced roses, undo each bloom's rotation and scale.
const depths=new WeakMap();
export function plantShadows(material){return depths.get(material);}
export function weavePlants(material,{fade}={}){
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:material.side,
    map:material.map,alphaMap:material.alphaMap,alphaTest:material.alphaTest});
  depths.set(material,depth);
  for(const mat of [material,depth]){
    const original=mat.onBeforeCompile,key=mat.customProgramCacheKey();
    const lit=mat===material;
    mat.customProgramCacheKey=()=>key+'-plant-'+lit+'-'+Boolean(fade);
    mat.onBeforeCompile=(shader,renderer)=>{
      original.call(mat,shader,renderer);
      Object.assign(shader.uniforms,foliageUniforms);
      if(fade)shader.uniforms.plantRange={value:new T.Vector2(...fade)};
      const varyings=(lit?'varying vec3 vPlantRest; varying vec2 vPlantMask;\n':'')+
        (fade?'varying float vPlantFade;\n':'');
      shader.vertexShader=windGLSL+varyings+'attribute vec3 plantFlex;\n'+
        (fade?'uniform vec2 plantRange;\n':'')+shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          vec4 plantPoint=vec4(position,1.);
          #ifdef USE_INSTANCING
            plantPoint=instanceMatrix*plantPoint;
          #endif
          vec3 plantWorld=(modelMatrix*plantPoint).xyz;
          ${lit?'vPlantRest=plantWorld; vPlantMask=plantFlex.yz;':''}
          ${fade?'vPlantFade=smoothstep(plantRange.x,plantRange.y,distance(plantWorld,elderEye)/elderReach);':''}
          if(plantFlex.x>0.){
            vec2 sway=elderWind(plantWorld)*plantFlex.x;
            vec3 swing=vec3(sway.x,-.075*plantFlex.x*length(sway),sway.y)*mat3(modelMatrix);
            #ifdef USE_INSTANCING
              mat3 basis=mat3(instanceMatrix);
              swing=(swing*basis)/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
            #endif
            transformed+=swing;
          }
        `);
      shader.fragmentShader=varyings+(lit?lightGLSL:'')+shader.fragmentShader;
      if(fade)shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
        #include <clipping_planes_fragment>
        if(vPlantFade>0. && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))<vPlantFade)discard;
      `);
      if(lit)shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        outgoingLight=elderLeafLight(outgoingLight,diffuseColor.rgb,normal*mat3(viewMatrix),vPlantRest,vPlantMask.x,vPlantMask.y);
        #include <opaque_fragment>
      `);
    };
  }
  return material;
}
