// The height, AO and roughness channels are co-registered with each bark
// scan. A short, perspective-correct height trace is used only near the eye.
export const barkLibrary=`
uniform sampler2D barkColour,barkNormal,barkSurface;
uniform vec4 barkSize;
uniform vec3 barkTint;
uniform float barkGain;
#ifdef ARBOR_CLOSE
  vec2 barkRelief(vec2 uv, vec3 eyeTS, float radius, float meters,vec2 gx,vec2 gy) {
    float amp=smoothstep(.015,.125,radius)*(1.-smoothstep(1.9,5.4,meters))*smoothstep(.07,.55,eyeTS.z);
    if(amp<.01)return uv;
    vec2 stepUV=eyeTS.xy/max(.49,eyeTS.z)*amp*barkSize.w/barkSize.xy;
    vec2 start=uv+(.82-barkSize.z)*stepUV;
    float before=.82-textureGrad(barkSurface,start,gx,gy).r;
    // March from the outside of the bark into its furrows and interpolate
    // between the bracketed samples. Explicit gradients protect oblique views.
    for(int i=1;i<=12;i++){
      float s=float(i)*.05;
      vec2 at=start-stepUV*s;
      float after=.82-s-textureGrad(barkSurface,at,gx,gy).r;
      if(after<=0.){
        float a=s-.05,b=s;
        for(int j=0;j<3;j++){
          float m=(a+b)*.5;
          float h=.82-m-textureGrad(barkSurface,start-stepUV*m,gx,gy).r;
          if(h>0.){a=m;before=h;}else{b=m;after=h;}
        }
        return start-stepUV*mix(b,a,clamp(-after/max(.0001,before-after),0.,1.));
      }
      before=after;
    }
    return start-.60*stepUV;
  }
#endif
`;

export const barkAndLeafNormals=`
  vec3 normal=normalize(vNormal);
  vec3 nonPerturbedNormal=normal;
  vec3 tangent=vArborTangent.xyz-normal*dot(normal,vArborTangent.xyz);
  tangent*=inversesqrt(max(dot(tangent,tangent),1.e-10));
  vec3 bitangent=cross(normal,tangent)*vArborTangent.w;
  float meters=length(vViewPosition);
  vec2 gx=dFdx(arbUv),gy=dFdy(arbUv);
  #ifdef ARBOR_CLOSE
    vec2 px=dFdx(vJoin.xy),py=dFdy(vJoin.xy);
  #endif
  if(vArborFlutter.x<0.){
    float radius=vArborFlutter.y;
    vec2 coord=arbUv;
    #ifdef ARBOR_CLOSE
      vec3 eyeDir=normalize(vViewPosition);
      coord=barkRelief(coord,vec3(dot(tangent,eyeDir),dot(bitangent,eyeDir),dot(normal,eyeDir)),radius,meters,gx,gy);
    #endif
    vec3 albedo=textureGrad(barkColour,coord,gx,gy).rgb;
    vec3 relief=textureGrad(barkNormal,coord,gx,gy).xyz*2.-1.;
    vec3 surface=textureGrad(barkSurface,coord,gx,gy).rgb;
    #ifdef ARBOR_CLOSE
      if(vJoin.z>.001){
        // Project the parent ring into the collar. The parent grain runs
        // up the trunk and turns into the grain of the departing branch.
        vec3 around=cross(viewMatrix[1].xyz,normal);
        around*=inversesqrt(max(dot(around,around),.0001));
        vec3 upward=cross(normal,around);
        vec3 turn=vec3(dot(around,eyeDir),dot(upward,eyeDir),dot(normal,eyeDir));
        vec2 st=barkRelief(vJoin.xy,turn,.18,meters,px,py);
        vec3 coat=textureGrad(barkColour,st,px,py).rgb;
        vec3 bump=textureGrad(barkNormal,st,px,py).rgb*2.-1.;
        vec3 wear=textureGrad(barkSurface,st,px,py).rgb;
        vec3 tilt=bump.x*around+bump.y*upward;
        float w=smoothstep(.025,.96,vJoin.z+(wear.r-surface.r)*.35);
        albedo=mix(albedo,coat,w);
        surface=mix(surface,wear,w);
        relief=mix(relief,vec3(dot(tilt,tangent),dot(tilt,bitangent),bump.z),w);
      }else if(vJoin.z<-.5){
        // Irregular annual rings and radial drying checks on broken wood.
        vec2 q=vJoin.xy;
        float r=length(q)+.03*(surface.r-barkSize.z)+.017*sin(7.*q.x+4.*q.y);
        float ring=r*17.+.29*sin(19.*r)+.13*relief.x;
        float split=abs(sin(4.*atan(q.y,q.x)+.3*r+.05*relief.y));
        float checks=smoothstep(.31,.9,r)*(1.-smoothstep(.009,.067,split));
        float ringShade=.83+.12*sin(6.283*ring)+.09*relief.y;
        float heart=1.-smoothstep(.74,.95,r);
        albedo=mix(albedo,vec3(.29,.157,.067)*ringShade*(1.-.62*checks),heart);
        relief.xy*=1.-.65*heart;
      }
    #endif
    // The extra fine scale follows the twist in the wood. Its integer
    // horizontal period keeps both samples continuous over the UV seam.
    float footprint=max(length(gx),length(gy));
    float broad=1.-smoothstep(.065,.30,footprint);
    float micro=(1.-smoothstep(1.8,10.,meters))*(1.-smoothstep(.004,.025,footprint));
    vec3 pores=vec3(0.,0.,.82);
    if(micro>.001){
      vec2 grain=coord*vec2(5.,4.)+vec2(.37,.14);
      pores=textureGrad(barkNormal,grain,gx*vec2(5.,4.),gy*vec2(5.,4.)).xyz*2.-1.;
    }
    vec2 slope=relief.xy*barkGain+pores.xy*micro*.31;
    // Height and occlusion are already aligned with the grain. They keep
    // the cracks legible under the canopy when direct sunlight is blocked.
    float ridge=surface.r-barkSize.z;
    float ambient=mix(.35,1.,surface.g)*clamp(1.+ridge*.94,.68,1.17);
    diffuseColor.rgb*=albedo*barkTint*ambient;
    diffuseColor.rgb*=1.+micro*(pores.z-.82)*.23;
    normal=normalize(normal*max(.49,relief.z)+broad*(slope.x*tangent+slope.y*bitangent));
    #ifdef ARBOR_CLOSE
      roughnessFactor=clamp(.83*surface.b+.085-.36*ridge,.48,.95);
    #endif
  }
  #ifndef ARBOR_SIMPLIFIED
  else{
    vec3 relief=textureGrad(arbRelief,arbUv,gx,gy).xyz*2.-1.;
    float broad=1.-smoothstep(32.,88.,meters);
    #ifdef ARBOR_CLOSE
      normal=gl_FrontFacing?normal:-normal;
      normal=normalize(normal*max(.55,relief.z)+broad*(relief.x*tangent+relief.y*bitangent));
      roughnessFactor=.61;
    #else
      vec2 detailUV=arbUv*vec2(6.,5.);
      vec3 pores=textureGrad(arbPores,detailUV,gx*vec2(6.,5.),gy*vec2(6.,5.)).rgb*2.-1.;
      float micro=1.-smoothstep(4.,28.,meters);
      vec2 slope=relief.xy*.73+pores.xy*micro*.21;
      normal=normalize(normal*max(.57,relief.z)+broad*(slope.x*tangent+slope.y*bitangent));
      diffuseColor.rgb*=1.+pores.b*micro*.19;
    #endif
  }
  #endif
`;
