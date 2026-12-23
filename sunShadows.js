import * as T from 'three';
import {setDepthMode} from './precision.js';

// Only the first light contributes radiance. All presets have a landscape
// cascade beyond the local map. Cinematic adds its own contact layer.
function install(){
  const chunks=T.ShaderChunk;
  if(chunks.shadowmap_pars_fragment.includes('float hillShadow('))return;
  chunks.shadowmap_pars_fragment+=`
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS >= 2
  float hillEdge(vec4 coord){
    vec3 st=abs(2.*coord.xyz/coord.w-1.);
    // Round the corners of the blend and finish before the PCF kernel
    // can touch a border, including the ends of the light's depth range.
    return max(st.z,mix(max(st.x,st.y),length(st.xy),.42));
  }
  float hillSample(sampler2D map,DirectionalLightShadow s,vec4 coord){
    return getShadow(map,s.shadowMapSize,s.shadowIntensity,s.shadowBias,s.shadowRadius,coord);
  }
  float hillShadow(){
    float contact=1.,local=1.,landscape=1.,localWeight=1.;
    #if NUM_DIR_LIGHT_SHADOWS == 3
      localWeight=smoothstep(.62,.97,hillEdge(vDirectionalShadowCoord[2]));
      if(localWeight<1.)contact=hillSample(directionalShadowMap[2],directionalLightShadows[2],vDirectionalShadowCoord[2]);
      if(localWeight==0.)return contact;
    #endif
    float horizonWeight=smoothstep(.58,.96,hillEdge(vDirectionalShadowCoord[0]));
    if(horizonWeight<1.)local=hillSample(directionalShadowMap[0],directionalLightShadows[0],vDirectionalShadowCoord[0]);
    if(horizonWeight>0.){
      float fade=smoothstep(.57,.97,hillEdge(vDirectionalShadowCoord[1]));
      if(fade<1.)landscape=mix(hillSample(directionalShadowMap[1],directionalLightShadows[1],vDirectionalShadowCoord[1]),1.,fade);
    }
    return mix(contact,mix(local,landscape,horizonWeight),localWeight);
  }
  #endif
  `;
  const insert=(key,pattern,body)=>{
    const source=chunks[key],match=source.match(pattern)?.[0];
    if(!match)throw Error('Shadow chunk mismatch: '+key);
    chunks[key]=source.replace(match,'\n#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS >= 2\n'+body+'\n#else\n'+match+'\n#endif\n');
  };
  insert('lights_fragment_begin',/DirectionalLight directionalLight;[\s\S]*?#pragma unroll_loop_end/,`
    getDirectionalLightInfo( directionalLights[0],directLight );
    if(receiveShadow&&directLight.visible)directLight.color*=hillShadow();
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  `);
  insert('shadowmask_pars_fragment',/DirectionalLightShadow directionalLight;[\s\S]*?#pragma unroll_loop_end/,
    'shadow*=receiveShadow?hillShadow():1.;');
}

export function cascades(scene,sun,buffers,maxSide){
  install();
  const landscape=new T.DirectionalLight(),close=new T.DirectionalLight();
  for(const layer of [landscape,close]){
    setDepthMode(layer.shadow.camera,buffers.reversed);
    layer.castShadow=true;
    scene.add(layer,layer.target);
  }
  landscape.shadow.autoUpdate=false;
  landscape.shadow.radius=1.1;
  close.shadow.mapSize.setScalar(Math.min(2048,maxSide));
  close.shadow.radius=1.4;
  const target=new T.Vector3(),forward=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3();
  const island=new T.Vector3(0,55,0),previous=new T.Vector3(),priorKey=new T.Vector3();
  let age=0;
  function project(layer,dir,size,range){
    const shadow=layer.shadow,sc=shadow.camera;
    const pitch=2*size/shadow.mapSize.x;
    // Snap to the actual light-space texel grid. A coarse world-space
    // snap shifts a whole strip of shadows each time the camera moves.
    for(const v of [right,up]){
      const along=v.dot(target);
      target.addScaledVector(v,Math.round(along/pitch)*pitch-along);
    }
    layer.target.position.copy(target);
    layer.position.copy(target).addScaledVector(dir,range);
    if(sc.right!==size){
      Object.assign(sc,{left:-size,right:size,bottom:-size,top:size,near:2,far:2*range});
      sc.updateProjectionMatrix();
    }
    shadow.normalBias=pitch*(layer===landscape?.70:1.);
    shadow.bias=(buffers.reversed?1:-1)*.40*pitch/(2*range);
  }
  return {close,update(camera,light,quality){
    const p=camera.position,key=light.key,cinematic=quality===3;
    camera.getWorldDirection(forward);
    right.crossVectors(sun.shadow.camera.up,key).normalize();
    up.crossVectors(key,right);
    // Continuous sizing and centring avoid a cut when crossing an altitude
    // threshold. The outer map gradually frames the island from overhead.
    const high=T.MathUtils.smoothstep(p.y,50,1160);
    const local=(cinematic?145:185)+Math.min(930,Math.max(0,p.y-28)*.73);
    target.copy(p).addScaledVector(forward,local*.38);
    target.y=T.MathUtils.lerp(target.y,55,high);
    project(sun,key,local,2150);
    const radius=T.MathUtils.lerp([504,680,770,920][quality],2070,high);
    const size=Math.min(maxSide,[1024,1536,2048,2560][quality]);
    const outer=landscape.shadow;
    if(outer.mapSize.x!==size){
      outer.mapSize.setScalar(size);outer.map?.dispose();outer.map=null;
    }
    // Distant silhouettes change slowly. Keep their matrix and depth image
    // together between redraws, invalidating immediately on a camera cut.
    target.copy(p).addScaledVector(forward,radius*.31).lerp(island,high);
    target.y=T.MathUtils.lerp(p.y,55,high);
    if(!outer.map||++age>=[18,13,9,6][quality]||
       previous.distanceToSquared(target)>(radius*.04)**2||priorKey.distanceToSquared(key)>.000004){
      previous.copy(target);priorKey.copy(key);age=0;
      project(landscape,key,radius,3450);
      outer.needsUpdate=true;
    }
    close.visible=cinematic;
    if(cinematic){
      const detail=(22+Math.min(86,Math.max(0,p.y-68)*.17))*2/3;
      target.copy(p).addScaledVector(forward,detail*.39);
      project(close,key,detail,540);
    }else if(close.shadow.map){
      close.shadow.map.dispose();close.shadow.map=null;
    }
  }};
}
