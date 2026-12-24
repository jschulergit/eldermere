import * as T from 'three';

// Temporal HDR resolve. Depth history is logarithmic so the same rejection
// test works at ground level and in flight over the far mountains.
const vert=`varying vec2 tc;
void main(){tc=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const common=`
uniform sampler2D frame;
uniform highp sampler2D zBuf;
uniform vec2 pixel;
uniform vec3 eye,light;
uniform mat4 camWorld,invProj;
uniform float nearZ,farZ,night,dusk,time;
varying vec2 tc;
float depth(vec2 uv){
  float s=texture2D(zBuf,uv).r;
  #ifndef USE_REVERSED_DEPTH_BUFFER
   s=1.-s;
  #endif
  return nearZ*farZ/(nearZ+(farZ-nearZ)*s);
}
vec3 unproject(vec2 uv,float z){
  vec4 q=invProj*vec4(2.*uv-1.,1.,1.);
  return q.xyz*(-z/q.z);
}
vec3 rayAt(vec2 xy,float z){return mat3(camWorld)*unproject(xy,z);}
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
float noise(vec2 v){return fract(52.982*fract(dot(v,vec2(.06711056,.00583715))));}
`;

// Log-average luminance, with a centre weight to keep bright skies from
// overpowering the meadow. The adaptation time is independent of frame rate.
const measure=common+`
void main(){
  vec2 p=(tc-.5)*vec2(.83,.72)+vec2(.5,.46);
  float l=luma(texture2D(frame,p).rgb);
  gl_FragColor=vec4(clamp((log2(max(l,.002))+10.)/14.,0.,1.));
}`;
const meter=`
uniform sampler2D logL,lastMeter;
uniform float rate,night;
void main(){
 float key=exp2(textureLod(logL,vec2(.5),5.).r*14.-10.);
 float ev=clamp(pow(.166/max(key,.003),.46),.77,1.44);
 float result=mix(texture2D(lastMeter,vec2(.5)).r*2.,mix(ev,1.,night),rate);
 gl_FragColor=vec4(result*.5);
}`;

const transport=common+`
#include <packing>
uniform sampler2D shadowNear,shadowFar;
uniform mat4 nearMatrix,farMatrix;
uniform float phase;
float shadowFade(vec3 coord){
  vec3 st=abs(2.*coord-1.);
  float edge=max(st.z,mix(max(st.x,st.y),length(st.xy),.42));
  return smoothstep(.62,.97,edge);
}
float visible(sampler2D tex,vec3 coord){
  float blocker=unpackRGBAToDepth(texture2D(tex,coord.xy));
  #ifdef USE_REVERSED_DEPTH_BUFFER
    return step(blocker,coord.z+.000002);
  #else
    return step(coord.z-.000002,blocker);
  #endif
}
void main(){
  float z=depth(tc);
  vec3 view=unproject(tc,z),ray=mat3(camWorld)*view;
  float distance=length(ray);
  vec3 dir=ray/distance;
  float r=fract(noise(gl_FragCoord.xy)+phase);
  vec3 spill=vec3(0.);
  if(z<130.){
    // One diffuse bounce. Sample visible surfaces on a spiral around the
    // receiver, using depth differences for distance and angular falloff.
    float stepX=max(.003,1.6*pixel.x);
    float stepY=max(.003,1.6*pixel.y);
    vec3 a=unproject(tc+vec2(stepX,0.),depth(tc+vec2(stepX,0.)))-view;
    vec3 b=view-unproject(tc-vec2(stepX,0.),depth(tc-vec2(stepX,0.)));
    vec3 c=unproject(tc+vec2(0.,stepY),depth(tc+vec2(0.,stepY)))-view;
    vec3 d=view-unproject(tc-vec2(0.,stepY),depth(tc-vec2(0.,stepY)));
    vec3 normal=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
    vec2 stepDir=vec2(cos(r*6.283),sin(r*6.283));
    float scale=min(101.,240./max(z,.5)+14.);
    for(int i=0;i<14;i++){
      float t=(float(i)+r+.15)/14.;
      vec2 uv=tc+stepDir*pixel*(2.5+scale*t*t);
      vec3 delta=unproject(uv,depth(uv))-view;
      float len=max(.001,length(delta));
      float face=max(.0,dot(normal,delta)/len);
      float weight=(.09+.91*face)*max(0.,1.-len/3.8);
      vec3 source=min(vec3(1.18),texture2D(frame,uv).rgb);
      spill+=source*weight;
      stepDir=mat2(-.73737,.67549,-.67549,-.73737)*stepDir;
    }
    spill*=.062*(1.-smoothstep(34.,130.,z));
  }
  // Integrate scattering through both shadow cascades. Density falls off
  // with altitude and sample spacing grows towards the far end of the ray.
  float beam=0.;
  if(night<.99&&light.y>.015){
    float reach=min(275.,distance);
    vec3 p1=(nearMatrix*vec4(eye,1.)).xyz,p2=(farMatrix*vec4(eye,1.)).xyz;
    vec3 d1=mat3(nearMatrix)*dir,d2=mat3(farMatrix)*dir;
    for(int i=0;i<24;i++){
      float t=(float(i)+r)/24.,s=reach*t*t;
      // Keep the shafts continuous through the same overlap as the surface
      // shadows. Only the two inner maps intersect most of this short ray.
      vec3 uv=p1+d1*s,outer=p2+d2*s;
      float blend=shadowFade(uv),hit=0.;
      if(blend<1.)hit=(1.-blend)*visible(shadowNear,uv);
      if(blend>0.){
        float fade=shadowFade(outer);
        hit+=blend*(fade<1.?mix(visible(shadowFar,outer),1.,fade):1.);
      }
      float f=exp(-.012*max(0.,eye.y+dir.y*s)-s*.006);
      beam+=hit*f*t;
    }
    float forward=clamp(dot(dir,light),0.,1.);
    beam*=reach/12.*(.00058+.0018*pow(forward,4.5)+.007*pow(forward,37.))*(1.-night);
  }
  gl_FragColor=vec4(spill,beam);
}`;
const accumulate=common+`
uniform sampler2D prior,bounce,adapted;
uniform mat4 oldVP,projection;
uniform vec4 pond[4];
uniform float confidence;
vec3 waterReflection(vec3 color,vec3 view,vec3 world){
  float dist=length(view);
  if(dist>135.||dist<.1)return color;
  bool wet=abs(world.y)<.009+.0001*dist;
  for(int i=0;i<4;i++){
    vec3 p=pond[i].xyz;
    wet=wet||(abs(world.y-p.y)<.012&&length(world.xz-p.xz)<pond[i].w);
  }
  if(!wet)return color;
  vec3 n=vec3(.016*sin(31.*world.x+time),1.,.019*cos(21.*world.z-time*.83));
  vec3 dir=reflect(normalize(view),transpose(mat3(camWorld))*normalize(n));
  float travel=.19;
  for(int i=0;i<30;i++){
    vec3 q=view+travel*dir;
    vec4 clip=projection*vec4(q,1.);
    vec2 p=clip.xy*(.5/clip.w)+.5;
    if(clip.w<0.||any(greaterThan(abs(p-.5),vec2(.49))))break;
    float t=depth(p);
    float delta=-q.z-t;
    if(delta>0.&&delta<.15+.13*travel){
      vec3 reflected=rayAt(p,t)+eye;
      if(reflected.y>world.y+.16){
        float w=1.-smoothstep(.38,.49,max(abs(p.x-.5),abs(p.y-.5)));
        return mix(color,texture2D(frame,p).rgb,.19*w*(1.-smoothstep(55.,135.,travel)));
      }
    }
    travel=travel*1.19+.084;
  }
  return color;
}
void main(){
  float z=depth(tc);
  vec3 view=unproject(tc,z);
  vec3 pos=eye+mat3(camWorld)*view;
  vec4 old=oldVP*vec4(pos,1.);
  vec2 uv=.5+.5*old.xy/max(old.w,.001);
  vec4 history=texture2D(prior,uv);
  float error=abs(exp2(history.w*14.)-1.-old.w);
  float trust=confidence*(1.-smoothstep(.025,.085,error/max(1.,old.w)));
  if(old.w<=0.||any(greaterThan(abs(uv-.5),vec2(.499))))trust=0.;
  vec3 a=texture2D(frame,tc).rgb;
  vec3 lo=a,hi=a,mean=a,second=a*a;
  vec2 gradient=vec2(0.);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    if(i==0&&j==0)continue;
    vec3 c=texture2D(frame,tc+pixel*vec2(float(i),float(j))).rgb;
    lo=min(lo,c);hi=max(hi,c);mean+=c;second+=c*c;
    gradient+=vec2(float(i),float(j))*sqrt(max(0.,luma(c)));
  }
  mean/=9.;
  vec3 sigma=sqrt(max(second/9.-mean*mean,vec3(0.)));
  // Use fixed pixel centres and filter along silhouettes before reprojecting
  // history. Mirror, sky and transparent details then share a stable grid.
  float edge=smoothstep(.085,.43,luma(sigma)/(.038+luma(mean)));
  if(edge>.001){
    float magnitude=length(gradient);
    vec2 tangent=vec2(-gradient.y,gradient.x)*(.95/max(.001,magnitude))*pixel;
    vec3 along=.5*(textureLod(frame,tc+tangent,0.).rgb+textureLod(frame,tc-tangent,0.).rgb);
    float isolated=smoothstep(.52,1.85,abs(luma(a-mean))/max(.001,luma(sigma)));
    float core=smoothstep(.055,.43,luma(a-mean));
    vec3 filtered=mix(a,along,.64*smoothstep(.04,.28,magnitude));
    a=mix(a,mix(filtered,mean,.12+.34*isolated),edge*(1.-.54*core));
  }
  vec4 fill=texture2D(bounce,tc);
  vec3 add=fill.rgb*clamp(sqrt(max(a,vec3(.002)))*1.32,.19,1.)+
    fill.a*mix(vec3(1.,.912,.747),vec3(1.,.682,.37),dusk);
  if(z<farZ*.994)a=waterReflection(a,view,pos);
  vec3 exposed=(a+add)*(2.*texture2D(adapted,vec2(.5)).r);
  vec3 scale=exposed/max(a+add,vec3(.0001));
  lo=max(lo,mean-1.65*sigma);hi=min(hi,mean+1.65*sigma);
  vec3 priorColor=clamp(history.rgb,(lo+add)*scale-.005,(hi+add)*scale+.005);
  float movement=length((uv-tc)/pixel);
  float historyWeight=mix(.904,.54,smoothstep(.8,22.,movement));
  float reject=smoothstep(.1,.56,abs(luma(priorColor)-luma(exposed)));
  vec3 resolved=mix(exposed,priorColor,trust*historyWeight*(1.-.42*reject));
  gl_FragColor=vec4(max(resolved,vec3(0.)),log2(1.+z)/14.);
}`;

export function makeResolve(renderer,camera,buffers,shared,sun,close,land){
  const drawCam=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const quad=new T.Mesh(new T.PlaneGeometry(2,2));quad.frustumCulled=false;
  const rt=(w,h)=>new T.WebGLRenderTarget(w,h,{type:buffers.color,depthBuffer:false});
  const bloom=rt(32,32),gi=rt(1,1);
  bloom.texture.generateMipmaps=true;
  bloom.texture.minFilter=T.LinearMipmapLinearFilter;
  const buffer=[rt(1,1),rt(1,1)],ev=[rt(1,1),rt(1,1)];
  const spots=Array.from({length:4},()=>new T.Vector4(0,-500,0,0));
  const q={...shared,projection:{value:camera.projectionMatrix},oldVP:{value:new T.Matrix4()},
    shadowNear:{value:null},shadowFar:{value:null},nearMatrix:{value:close.shadow.matrix},farMatrix:{value:sun.shadow.matrix},
    prior:{value:null},confidence:{value:0},phase:{value:0},pond:{value:spots},
    logL:{value:bloom.texture},lastMeter:{value:null},rate:{value:0},adapted:{value:null},bounce:{value:gi.texture}};
  const mat=fragmentShader=>new T.ShaderMaterial({uniforms:q,vertexShader:vert,fragmentShader,depthTest:false,depthWrite:false});
  const sample=mat(measure),integrate=mat(transport),expose=mat(meter),blend=mat(accumulate);
  const pass=(material,out)=>{quad.material=material;renderer.setRenderTarget(out);renderer.render(quad,drawCam)};
  let frame=0,previous=0,beforeNight=0,valid=false;
  const position=new T.Vector3(),rotation=new T.Quaternion();
  return {
    begin(enabled,w,h){
      if(!enabled){
        if(valid){for(const target of [...buffer,gi])target.setSize(1,1);}
        valid=false;return;
      }
      if(buffer[0].width!==w||buffer[0].height!==h){
        for(const target of buffer)target.setSize(w,h);
        gi.setSize(Math.ceil(w*.5),Math.ceil(h*.5));valid=false;
      }
    },
    finish(input,night){
      const now=performance.now(),i=frame++%2;
      const cut=!valid||position.distanceToSquared(camera.position)>25||Math.abs(rotation.dot(camera.quaternion))<.945||Math.abs(beforeNight-night)>.08||now-previous>1400;
      q.frame.value=input;q.confidence.value=cut?0:1;q.phase.value=(frame*.618033989)%1;
      q.rate.value=cut?1:1-Math.exp(-.002*Math.max(0,now-previous));
      q.lastMeter.value=ev[1-i].texture;q.adapted.value=ev[i].texture;
      q.prior.value=buffer[1-i].texture;
      q.shadowFar.value=sun.shadow.map?.texture;q.shadowNear.value=close.shadow.map?.texture;
      let count=0;
      for(const p of land.ponds){
        if((p.x-camera.position.x)**2+(p.z-camera.position.z)**2>135**2)continue;
        spots[count++].set(p.x,p.level,p.z,10);if(count===4)break;
      }
      for(;count<4;count++)spots[count].w=0;
      pass(sample,bloom);pass(expose,ev[i]);pass(integrate,gi);pass(blend,buffer[i]);
      position.copy(camera.position);rotation.copy(camera.quaternion);
      q.oldVP.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      valid=true;previous=now;beforeNight=night;
      return buffer[i].texture;
    }
  };
}
