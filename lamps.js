import * as T from 'three';

// A small, static irradiance volume covering the three inhabited districts.
// All of the hearths, windows and street lights share one filtered lookup,
// including the terrain and the reflection pass. Positions are in metres.
const nx=248,ny=90,nz=192;
const data=new Uint8Array(nx*ny*nz);
const field=new T.Data3DTexture(data,nx,ny,nz);
field.format=T.RedFormat;
field.minFilter=field.magFilter=T.LinearFilter;
field.needsUpdate=true;
export const afterDark={value:0};

// Sparse outdoor pools across the outlying towns. A two-metre texel holds
// warmth and the local lamp elevation, so rooftops stay dark above the stalls.
const width=1280,outer=new Uint8Array(width*width*2);
const villageLight=new T.DataTexture(outer,width,width,T.RGFormat);
villageLight.minFilter=villageLight.magFilter=T.LinearFilter;
villageLight.needsUpdate=true;
export {field as townIrradiance,villageLight as villageIrradiance};
function countryLamp(x,y,z,power,radius){
  const u=x*.5+639.5,v=z*.5+639.5,r=radius*.5;
  for(let j=Math.max(0,Math.floor(v-r));j<=Math.min(width-1,v+r);j++)
  for(let i=Math.max(0,Math.floor(u-r));i<=Math.min(width-1,u+r);i++){
    const t=((i-u)**2+(j-v)**2)/(r*r);
    if(t>=1)continue;
    const k=(i+j*width)*2,energy=power*(1-t)**2/(1+10*t),old=(outer[k]/127.5)**2;
    outer[k+1]=Math.min(255,Math.round((outer[k+1]*old+y*2*energy)/(old+energy)));
    outer[k]=Math.min(255,Math.round(127.5*Math.sqrt(old+energy)));
  }
  villageLight.needsUpdate=true;
}

export function lightField(mat){
  const original=mat.onBeforeCompile;
  const key=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+'-lamplit';
  mat.onBeforeCompile=function(shader,renderer){
    original.call(this,shader,renderer);
    shader.uniforms.townLight={value:field};
    shader.uniforms.villageLight={value:villageLight};
    shader.uniforms.townNight=afterDark;
    shader.fragmentShader='uniform highp sampler3D townLight; uniform sampler2D villageLight; uniform float townNight;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>',`
        if(townNight>0.){
          vec3 worldPt=(vec4(-vViewPosition,0.)*viewMatrix).xyz+cameraPosition;
          vec3 at=(worldPt+vec3(180.,2.,155.))/vec3(372.,112.5,288.);
          float f;
          if(all(greaterThan(at,vec3(0.)))&&all(lessThan(at,vec3(1.)))) f=texture(townLight,at).r;
          else{
            vec2 rural=texture(villageLight,worldPt.xz/2560.+.5).rg;
            f=rural.r*(1.-smoothstep(2.5,8.,abs(worldPt.y-rural.g*127.5)));
          }
          if(f>0.){
            float energy=4.*f*f/(1.+1.15*f*f);
            float wrap=.86+.22*dot(normal,viewMatrix[1].xyz);
            outgoingLight+=diffuseColor.rgb*vec3(1.,.397,.108)*energy*wrap*townNight;
          }
        }
        #include <opaque_fragment>`);
  };
}

export function lamps(scene){
  const coords=[], sizes=[];
  function halo(position,size){
    coords.push(...position);
    sizes.push(size);
  }
  function source([x,y,z],power,radius,size=0){
    if(size>0)halo([x,y,z],size);
    if(x<-180||x>192||z<-155||z>133){
      countryLamp(x,y,z,power,radius);return;
    }
    const X=(x+180)/1.5-.5,Y=(y+2)/1.25-.5,Z=(z+155)/1.5-.5;
    const n=Math.ceil(radius/1.25)+1;
    for(let k=Math.max(0,Math.floor(Z)-n);k<=Math.min(nz-1,Z+n);k++)
    for(let j=Math.max(0,Math.floor(Y)-n);j<=Math.min(ny-1,Y+n);j++)
    for(let i=Math.max(0,Math.floor(X)-n);i<=Math.min(nx-1,X+n);i++){
      const d2=((i-X)**2+(k-Z)**2)*2.25+((j-Y)*1.25)**2;
      if(d2>=radius*radius)continue;
      const t=d2/(radius*radius);
      const idx=(k*ny+j)*nx+i;
      const v=data[idx]/127.5;
      data[idx]=Math.min(255,Math.round(127.5*Math.sqrt(v*v+power*(1-t)**2/(1.+10.*t))));
    }
    field.needsUpdate=true;
  }
  function finish(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(coords,3));
    g.setAttribute('radius',new T.Float32BufferAttribute(sizes,1));
    const m=new T.PointsMaterial({size:1,transparent:true,blending:T.AdditiveBlending,
      color:0xff9f48,depthWrite:false,fog:false,opacity:.63});
    m.onBeforeCompile=s=>{
      s.vertexShader='attribute float radius;varying float lampPhase;varying float lampDistance;\n'+s.vertexShader
        .replace('#include <project_vertex>',`
          #include <project_vertex>
          lampDistance=length(mvPosition.xyz);
          lampPhase=dot(position,vec3(1.18,.41,3.96));
          mvPosition.xyz*=max(.55,1.-.34/max(.01,length(mvPosition.xyz)));
          gl_Position=projectionMatrix*mvPosition;`)
        .replace('gl_PointSize = size;', 'gl_PointSize = size * radius;')
        .replace('#include <logdepthbuf_vertex>',`
          gl_PointSize=clamp(gl_PointSize,4.,420.);
          #include <logdepthbuf_vertex>`);
      s.uniforms.lampTime=time;
      s.fragmentShader='uniform float lampTime;varying float lampPhase;varying float lampDistance;\n'+s.fragmentShader
        .replace('#include <map_particle_fragment>',`
          float r=2.*length(gl_PointCoord-.5);
          float shimmer=.97+.035*sin(lampPhase+lampTime*6.24)+.025*sin(11.2*lampTime);
          float haloGain=mix(.28,1.,smoothstep(3.,28.,lampDistance));
          diffuseColor.a*=haloGain*shimmer*(max(0.,exp(-5.5*r)-.0041)+.68*exp(-94.*r*r));`);
    };
    const time={value:0};
    const batch=new T.Points(g,m);batch.name='Lantern halos';scene.add(batch);
    return (t,night)=>{
      time.value=t;
      m.opacity=.63*night;
      batch.visible=night>0;
    };
  }
  return {source,halo,finish};
}
