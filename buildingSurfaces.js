import * as T from 'three';
import {pendingTexture} from './textures.js';

// The scanned grain runs up the V axis. Anchor both axes to local metres
// so adjacent boards do not all begin with the same knot at one corner.
export function boardUV(a,b,c,d,pitch=1){
  const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],u=d[0]-a[0],v=d[1]-a[1],w=d[2]-a[2];
  const width=Math.hypot(x,y,z),height=Math.hypot(u,v,w);
  const s=1/((width||1)*pitch),t=1/((height||1)*pitch);
  return [a,b,c,d].map(([X,Y,Z])=>{
    const across=(x*X+y*Y+z*Z)*s,along=(u*X+v*Y+w*Z)*t;
    return width>height?[along,across]:[across,along];
  });
}

// The priory already uses these two scans as full-size normals. Reuse the
// same GPU textures for pores and fibres elsewhere, without stamping tiny
// copies of the surrounding mortar lines or board joints onto every face.
const grainMaps=new Map();
export function buildingGrain(kind,wait){
  if(!grainMaps.has(kind)){
    const pending=[];
    const normal=pendingTexture('priory/'+kind+'-n.webp',{srgb:false,flipY:true,anisotropy:8},pending);
    grainMaps.set(kind,{normal,ready:pending[0]});
  }
  const entry=grainMaps.get(kind);
  wait.push(entry.ready);
  return entry.normal;
}

export class BuildingSurface extends T.MeshStandardMaterial{
  detail(normal,scale,strength){
    // Material.copy JSON-clones userData. Keep texture references out of
    // that step so the moving boats and the hall share the original maps.
    Object.defineProperty(this.userData,'detailNormal',{value:normal,configurable:true});
    this.userData.detailScale=scale;
    this.userData.detailStrength=strength;
    return this;
  }
  copy(source){
    super.copy(source);
    const {detailNormal,detailScale,detailStrength}=source.userData;
    if(detailNormal)this.detail(detailNormal,detailScale,detailStrength);
    return this;
  }
  onBeforeCompile(shader){
    const {detailNormal,detailScale,detailStrength}=this.userData;
    if(!detailNormal)return;
    shader.uniforms.surfaceGrain={value:detailNormal};
    shader.uniforms.grainParams={value:new T.Vector2(detailScale,detailStrength)};
    shader.fragmentShader='uniform sampler2D surfaceGrain; uniform vec2 grainParams;\n'+
      shader.fragmentShader.replace('#include <normal_fragment_maps>',
        T.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;',`
          vec2 grainUv=vNormalMapUv*grainParams.x+vec2(.42,.77);
          vec2 footprint=fwidth(grainUv);
          float weight=1.-smoothstep(.006,.033,max(footprint.x,footprint.y));
          mapN.xy+=grainParams.y*weight*(texture2D(surfaceGrain,grainUv).xy*2.-1.);
          mapN.xy*=normalScale;
        `));
  }
}
