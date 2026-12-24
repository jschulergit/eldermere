import * as THREE from 'three'
import {foliageUniforms} from './foliage.js'

const { cos, sin, PI } = Math, TAU = 2*PI
const { smoothstep } = THREE.MathUtils

// +Z points from tail to bill. The two halves of each wing bend at the
// shoulder and wrist, with the outer feathers lagging the power stroke.
function animal(species, capacity, group) {
  const small = species === 'Swallows', butterfly = species === 'Butterflies'
  const pos = [], colors = [], wings = [], index = []
  const pigment = new THREE.Color()
  function vertex(x,y,z,c,side=0) {
    pos.push(x,y,z)
    pigment.setHex(c)
    colors.push(pigment.r,pigment.g,pigment.b)
    wings.push(side, butterfly ? .002 : .044, butterfly ? .07 : .394)
    return pos.length/3 - 1
  }
  function quad(a,b,c,d,side=1) {
    if (side>0) index.push(a,b,c,c,b,d)
    else index.push(a,c,b,c,d,b)
  }
  function lathe(offset, sections, count, dorsal, ventral) {
    let prev
    for (const [z,y,w,h] of sections) {
      const start = pos.length/3
      for (let i=0; i<count; ++i) {
        const a = i*TAU/count
        vertex(offset+w*cos(a), y+h*sin(a), z, sin(a)>-.1 ? dorsal : ventral)
        if (prev!==undefined) {
          const j = (i+1)%count
          quad(prev+i,prev+j,start+i,start+j)
        }
      }
      prev = start
    }
  }
  if (butterfly) {
    lathe(0,[[-.028,0,.0004,.0004],[-.009,0,.003,.003],[.009,0,.004,.004],[.015,0,.001,.001]],8,0x38251f,0x4f4132)
    for(const side of [-1,1]){
      const j=vertex(.001*side,.002,.011,0x251918)
      vertex(.0017*side,.002,.011,0x251918)
      vertex(.011*side,.008,.026,0x34241a)
      vertex(.0119*side,.008,.026,0x34241a)
      quad(j,j+1,j+2,j+3,side)
    }
    for (const side of [-1,1]) {
      const center = vertex(.002*side,.001,0,0x402719,side)
      const border = [[3,9],[26,24],[47,33],[58,30],[61,21],[55,11],[43,3],[31,-3],
        [40,-9],[39,-16],[34,-22],[24,-25],[15,-25],[6,-21],[3,-12]]
      let prev
      for (const r of [.61,.79,.87,1]) {
        const start = pos.length/3
        for (let i=0; i<border.length; ++i) {
          const [x,z] = border[i]
          let color = i===7 ? 0x422b20 : 0xe9841c
          if (r===.79) color = 0xffbe3f
          if (r>.8) color = r<1 && (i===3 || i===5 || i===10 || i===12) ? 0xfbe79c : 0x2a221d
          const n = vertex(.001*x*side*r,.001,.001*z*r,color,side)
          if (i===0) continue
          if (prev===undefined) index.push(center,n-1,n)
          else quad(prev+i-1,n-1,prev+i,n)
        }
        prev = start
      }
    }
  } else {
    const back = small ? 0x202934 : 0xb4bdc3, breast = small ? 0xdbc49f : 0xf5f2e9
    const flight = small ? 0x31343c : 0xd0d5d8, ink = 0x252832
    lathe(0,[[-.274,.0,.002,.002],[-.175,0,.041,.041],[-.052,0,.074,.073],
      [.054,-.008,.078,.084],[.138,0,.065,.068],[.2,.024,.042,.041],[.235,.034,.002,.002]],18,back,breast)
    lathe(0,[[.134,.032,.01,.012],[.176,.042,.05,.05],[.22,.042,.055,.053],
      [.252,.041,.036,.036],[.264,.038,.002,.002]],16,small?ink:breast,small?0xb35532:breast)
    lathe(0,[[.244,.034,.028,.018],[.282,.032,.014,.012],[small ? .291 : .338,.022,.001,.002]],
      6,small?ink:0xe9a332,small?ink:0xd07d23)
    for (const side of [-1,1]) {
      lathe(.05*side,[[.214,.053,.001,.001],[.222,.053,.006,.007],[.229,.053,.001,.001]],10,ink,ink)
      // Pale, overlapping scapulars sit on the mantle behind the shoulder.
      for(let j=0;j<5;j++){
        const off=(.011+.012*j)*side,high=.075-.00135*j*j
        const tip=vertex(off,high-.029,-.215+.014*j,small?flight:0x909fa7)
        vertex(off-.009,high,-.061,back)
        vertex(off+.009,high,-.061,back)
        vertex(off,high+.006,.025,back)
        quad(tip,tip+1,tip+2,tip+3)
      }
      const end = small ? -.526 : -.34
      const tail = vertex(0,0,-.123,back)
      vertex(side*.039,.002,-.155,back)
      vertex(0,-.005,small?-.281:-.352,small?ink:breast)
      vertex(side*.108,.009,end,small?ink:breast)
      quad(tail,tail+1,tail+2,tail+3,side)
      // A cambered leading edge, swept primaries and a contrasting tip.
      const span = small
        ? [[.044,.085,-.114],[.16,.125,-.105],[.33,.153,-.045],[.394,.146,-.039],
           [.51,.12,-.042],[.659,.033,-.073],[.781,-.089,-.125],[.836,-.157,-.161]]
        : [[.044,.078,-.125],[.175,.105,-.131],[.294,.131,-.112],[.394,.153,-.081],
           [.505,.124,-.091],[.592,.085,-.122],[.631,.057,-.144],[.69,.014,-.154],
           [.75,-.058,-.175],[.79,-.115,-.182],[.834,-.174,-.181]]
      let prev
      for (const [x,lead,trail] of span) {
        const dark = x>.624
        const v = vertex(side*x,.023,lead,dark?ink:flight,side)
        vertex(side*x,.023+.074*(lead-trail),lead*.66+trail*.34,dark?ink:back,side)
        vertex(side*x,.014,trail,small || (dark && x<.78) ? ink : breast,side)
        if (prev!==undefined) {
          quad(prev,v,prev+1,v+1,side)
          quad(prev+1,v+1,prev+2,v+2,side)
        }
        prev=v
      }
      // Separate tapered primaries follow the same wrist as the flight
      // surface. Shorter, tightly packed secondaries run into the body.
      for(let j=1;j<span.length-1;j++){
        const [x,,edge]=span[j],next=span[j+1]
        const winglet=x>.43,fan=winglet?.087:.049
        const col=small||x>.61?ink:0xc1cdd2
        const start=vertex(x*side,.017,edge+.025,col,side)
        vertex(next[0]*side,.017,next[2]+.025,col,side)
        const mid=x+(next[0]-x)*.59
        vertex((mid-.017)*side,.014,edge-fan*.61,col,side)
        vertex((mid+.024)*side,.013,edge-fan*.69,col,side)
        vertex((mid+.026)*side,.009,edge-fan,small?ink:x>.63?0xe8edf1:0xabb6c1,side)
        quad(start,start+1,start+2,start+3,side)
        index.push(start+2,start+3,start+4)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  g.setAttribute('wingJoints',new THREE.Float32BufferAttribute(wings,3))
  const beat = new THREE.InstancedBufferAttribute(new Float32Array(capacity*2),2)
  beat.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('wingAngles',beat)
  g.setIndex(index)
  g.computeVertexNormals()
  const m = new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide})
  m.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `
      #include <common>
      attribute vec3 wingJoints;
      attribute vec2 wingAngles;
    `).replace('#include <beginnormal_vertex>', `
      #include <beginnormal_vertex>
      vec3 birdPos = position;
      if (wingJoints.x != 0.) {
        vec2 wingCos = cos(wingAngles), wingSin = sin(wingAngles);
        float span = abs(position.x);
        vec2 arm = vec2(min(span,wingJoints.z)-wingJoints.y, max(0.,span-wingJoints.z));
        birdPos.x = wingJoints.x*(wingJoints.y + dot(wingCos,arm));
        birdPos.y += dot(wingSin,arm);
        float outer = smoothstep(wingJoints.z-.06,wingJoints.z+.06,span);
        float c = mix(wingCos.x,wingCos.y,outer);
        float s = mix(wingSin.x,wingSin.y,outer)*wingJoints.x;
        objectNormal.xy = mat2(c,s,-s,c)*objectNormal.xy;
      }
    `).replace('#include <begin_vertex>', 'vec3 transformed = birdPos;')
  }
  const mesh = new THREE.InstancedMesh(g,m,capacity)
  mesh.name = species
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.count = 0
  group.add(mesh)
  return {mesh,beat}
}

function setFlight(batch, matrix, inner, outer) {
  const i = batch.mesh.count++
  batch.mesh.setMatrixAt(i,matrix)
  batch.beat.setXY(i,inner,outer)
}
function finish(batch) {
  batch.mesh.visible = !!batch.mesh.count
  batch.mesh.instanceMatrix.needsUpdate = true
  batch.beat.needsUpdate = true
}

function soar(group,surfaceAt,habitat) {
  const gulls = animal('Gulls',84,group), swallows = animal('Swallows',112,group)
  const paths = []
  function flock(batch, count, x,z,rx,rz,altitude,speed,start) {
    for (let i=0; i<count; ++i) {
      const phase = start+i*2.32
      paths.push({batch,x,z,rx:rx*(1+.07*sin(phase)),rz:rz*(1+.068*cos(phase)),phase,
        y:altitude+2.65*i,angle:start+i*.146,rate:speed*(1+.014*sin(i))/(.5*(rx+rz))})
    }
  }
  flock(gulls,4, 9,237, 83,113, 65, 10.3, 1.2)
  flock(gulls,3, -52,-412, 170,98, 41, -11.2, 2.63)
  flock(gulls,3, 52,856, 108,145, 49, 9.9, 5.3)
  flock(swallows,3, -124,-102, 86,96, 90, -12.7, 2.2)
  flock(swallows,3, -32,39, 43,62, 36, 10.4, .95)
  flock(swallows,2, 309,146, 58,65, 99, -11.5, 3.8)
  // Draw loose coastal circuits and feeding flights from the same banks
  // and pastures that passed the habitat survey. Sample the terrain under
  // each arc before placing it, so a headland cannot cut through the flock.
  function circuits(batch,sites,spacing,limit){
    const coastal=batch===gulls
    const used=paths.filter(p=>p.batch===batch)
    for(const {x,z,id} of sites){
      if(used.length>=limit)break
      if(used.some(p=>(x-p.x)**2+(z-p.z)**2<spacing*spacing))continue
      const angle=(id*.618034%1)*TAU,rx=(coastal?69:29)+11*cos(angle),rz=(coastal?51:23)+8*sin(angle)
      let top=0
      for(let i=0;i<40;i++){
        const a=i*TAU/40
        for(const radius of [.87,1,1.13]){
          const sample=surfaceAt(x+radius*rx*cos(a),z+radius*rz*sin(a))
          top=Math.max(top,sample?.y??0)
        }
      }
      flock(batch,2+(id%3),x,z,rx,rz,top+(coastal?22:13),(id%2?-1:1)*(coastal?11:12.5),angle)
      used.push({x,z})
    }
  }
  if(habitat){
    circuits(gulls,habitat.banks,420,27)
    circuits(swallows,habitat.fields.map(r=>r.home),265,33)
  }
  const matrix = new THREE.Matrix4(), pos = new THREE.Vector3(), forward = new THREE.Vector3()
  const up = new THREE.Vector3(), right = new THREE.Vector3(), vertical = new THREE.Vector3(0,1,0)
  return (camera,t,daylight) => {
    gulls.mesh.count = swallows.mesh.count = 0
    for (const p of paths) {
      const small = p.batch===swallows
      const a = p.angle + t*p.rate, b = a*2+p.phase, c = 3*a+p.phase
      pos.set(p.x+p.rx*cos(a)+4*sin(b),p.y+3.4*sin(b)+1.6*cos(c),p.z+p.rz*sin(a)+3*cos(c))
      const distance=pos.distanceTo(camera.position),limit=small?420:940
      if(distance>=limit)continue
      forward.set(-p.rx*sin(a)+8*cos(b), 6.8*cos(b)-4.8*sin(c), p.rz*cos(a)-9*sin(c))
      forward.multiplyScalar(Math.sign(p.rate)).normalize()
      const bank = Math.sign(p.rate)*(.14+.072*sin(b)+(small ? .14 : 0)) + .039*sin(.9*t+p.phase)
      right.crossVectors(vertical,forward).normalize().applyAxisAngle(forward,bank)
      up.crossVectors(forward,right)
      const visibility=daylight*(1-smoothstep(distance,.78*limit,limit))
      matrix.makeBasis(right,up,forward).scale(up.setScalar(visibility*((small ? .32 : 1.02)+.024*cos(p.phase))))
      matrix.setPosition(pos)
      const bursts = smoothstep(sin((small ? 2.2 : .96)*t+p.phase),small ? -.2 : .36,.97)
      const rhythm = t*(small?34:18.4)+p.phase*6+sin(a)
      const arch = (small ? .10 : .205) + .052*sin(c)
      setFlight(p.batch,matrix,arch+bursts*.51*sin(rhythm),-.17+bursts*.77*sin(rhythm-.58))
    }
    finish(gulls)
    finish(swallows)
  }
}

// Sparse meadow activity is anchored to five-metre cells, so turning or
// moving the camera cannot carry any insects or seeds along with it.
function nearGround(group,surfaceAt) {
  const insects = animal('Butterflies',128,group)
  const g = new THREE.BufferGeometry()
  const points = new THREE.BufferAttribute(new Float32Array(1215*3),3)
  const glint = new THREE.BufferAttribute(new Float32Array(1215*2),2)
  points.setUsage(THREE.DynamicDrawUsage)
  glint.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('position',points)
  g.setAttribute('seedLight',glint)
  const seeds = new THREE.Points(g,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec2 seedLight;
      varying float alpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((3.5+seedLight.x*5.)/max(.1,-mv.z),1.25,6.5);
        alpha = seedLight.y;
      }`,
    fragmentShader:`
      varying float alpha;
      void main() {
        vec2 p = gl_PointCoord-.5;
        float soft = 1. - smoothstep(.06,.5,length(p));
        gl_FragColor = vec4(1.55,1.26,.76,soft*alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  seeds.name = 'Drifting seeds and sunlit pollen'
  seeds.frustumCulled = false
  group.add(seeds)
  const mx = new THREE.Matrix4(), insect = new THREE.Object3D()
  const v = new THREE.Vector3()
  return (camera,t,daylight) => {
    insects.mesh.count = 0
    if (!daylight) {
      insects.mesh.visible = seeds.visible = false
      return
    }
    const eye = camera.position
    const ix = Math.floor(eye.x/5), iz = Math.floor(eye.z/5)
    let n = 0
    for (let x=ix-4; x<=ix+4; ++x) for (let z=iz-4; z<=iz+4; ++z) {
      let k = Math.imul(x,73856093)^Math.imul(z,19349663)^131
      k = Math.imul(k ^ k>>>16,0x7feb352d)
      k = Math.imul(k ^ k>>>15,0x846ca68b)
      const s = ((k ^ k>>>16)>>>0)/4294967296
      const u = 5*x+2.5+1.25*cos(73*s), w = 5*z+2.5+1.25*sin(92*s)
      const h = surfaceAt(u,w)
      if (!h || h.grass<.38 || Math.abs(eye.y-h.y)>21) continue
      if (s < .135*h.grass) {
        const count = s < .034 ? 2 : 1
        for (let j=0; j<count; ++j) {
          const a = 1.36*t+136*s+j*2.1, b = .6*a+30*s
          const px = u+1.05*cos(a)+.26*sin(b*4), pz = w+.74*sin(a)+.57*cos(b)
          const surf = surfaceAt(px,pz)
          if (!surf || surf.grass<.03) continue
          const py = surf.y+.91+.32*sin(b*2)+.09*sin(5.7*a)+.046*cos(a*8.4)
          insect.position.set(px,py,pz)
          const fade = daylight*(1-smoothstep(eye.distanceTo(insect.position),9,16))
          if (!fade) continue
          insect.rotation.set(.25*sin(a*2),-a,.33*cos(a*1.7),'YXZ')
          insect.scale.setScalar(fade*smoothstep(surf.grass,.03,.38)*(.91+.18*sin(61*s)))
          const cycle = a*33+2.04*sin(b*2)
          const flap = .54+.81*sin(cycle)*(.68+.32*cos(b))
          mx.compose(insect.position,insect.quaternion,insect.scale)
          setFlight(insects,mx,flap,flap)
        }
      }
      // Light pollen rises in puffs over warm meadow patches. Low,
      // backlit views catch the particles against the darker tree line.
      if(foliageUniforms.elderCinema.value&&h.grass>.51){
        const sun=foliageUniforms.elderSun.value
        const age=(s+t*.149)%1
        for(let j=0;j<12;j++){
          const phase=175*s+2.39996*j
          const f=phase+t*.89
          const radius=.11+.47*age+.049*j
          v.set(u+3.3*(age-.5)+cos(phase)*radius+.13*sin(f),
            h.y+.48+1.54*age+.48*sin(phase*2.1)+.125*cos(f),
            w+1.28*(age-.5)+radius*sin(phase)+.13*cos(f*.71))
          const d=eye.distanceTo(v)
          if(d<.32||d>11)continue
          const forward=Math.max(0,((v.x-eye.x)*sun.x+(v.y-eye.y)*sun.y+(v.z-eye.z)*sun.z)/d)
          const sparkle=(.095+.50*forward**4)*sin(PI*age)**2*(1-smoothstep(d,4,11))
          points.setXYZ(n,v.x,v.y,v.z)
          glint.setXY(n++,-.31+.12*cos(phase),daylight*sparkle)
        }
      }
      for (let j=0; j<3; ++j) {
        const r = (s*(j+1)*20.71+.239*j)%1, age = (r+t/(8+6*s))%1
        const phase = r*TAU+t*.94
        v.set(u+1.6*cos(r*17)+5*(age-.5)+.18*sin(phase),
          h.y+.82+1.7*r+.35*sin(phase)+.28*cos(phase*.57),
          w+1.9*sin(75*r)+1.8*(age-.5)+.3*cos(phase))
        const d = eye.distanceTo(v)
        if (d>=14 || d<.25) continue
        const visibility = smoothstep(d,.25,1.1)*(1-smoothstep(d,6,14))
        const glow = (.32+.2*r+.14*cos(phase*1.84))*sin(PI*age)**2
        points.setXYZ(n,v.x,v.y,v.z)
        glint.setXY(n,r,visibility*glow*daylight)
        n++
      }
    }
    finish(insects)
    seeds.visible = !!n
    if (n) {
      g.setDrawRange(0,n)
      points.needsUpdate = glint.needsUpdate = true
    }
  }
}

// Pulses follow individual clocks within loose colonies. The colony seed is
// tied to the ground so the pattern stays put when the camera turns.
function fireflies(group,surfaceAt) {
  const g = new THREE.BufferGeometry()
  const points = new THREE.BufferAttribute(new Float32Array(512*3),3).setUsage(THREE.DynamicDrawUsage)
  const light = new THREE.BufferAttribute(new Float32Array(512*2),2).setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('position',points)
  g.setAttribute('glow',light)
  const viewport = new THREE.Vector2()
  const field = new THREE.Points(g,new THREE.ShaderMaterial({
    uniforms:{viewport:{value:viewport}},
    blending:THREE.AdditiveBlending, transparent:true, depthWrite:false,
    vertexShader:`
      uniform vec2 viewport;
      attribute vec2 glow;
      varying vec2 lamp;
      void main() {
        vec4 eye = modelViewMatrix*vec4(position,1.);
        gl_Position = projectionMatrix*eye;
        float scale = viewport.y*.00054*projectionMatrix[1][1];
        gl_PointSize = clamp(6. + 84./max(1.,-eye.z),8.,34.)*scale;
        lamp = glow;
      }`,
    fragmentShader:`
      varying vec2 lamp;
      void main() {
        vec2 p = gl_PointCoord-.5;
        float d = dot(p,p);
        float core = exp(-295.*d);
        float haze = .17*exp(-24.*d);
        vec3 amber = mix(vec3(1.,.38,.032),vec3(1.,.79,.16),lamp.y);
        gl_FragColor = vec4(amber*(2.6*core+haze),lamp.x);
      }`
  }))
  field.frustumCulled = false
  field.onBeforeRender = renderer=>renderer.getDrawingBufferSize(viewport)
  field.name='Fireflies'
  group.add(field)
  const pos = new THREE.Vector3()
  return (camera,t,night) => {
    field.visible=false
    if (!night) return
    const eye = camera.position
    const ix=Math.floor(eye.x/10), iz=Math.floor(eye.z/10)
    let n=0
    for (let x=ix-4;x<=ix+4;x++) for (let z=iz-4;z<=iz+4;z++) {
      let k = Math.imul(x,73856093)^Math.imul(z,19349663)^633
      k = Math.imul(k ^ k>>>16,0x7feb352d)
      k = Math.imul(k ^ k>>>15,0x846ca68b)
      const seed = ((k ^ k>>>16)>>>0)/4294967296
      if (seed>.36) continue
      const x0=10*x+5+2.4*cos(seed*197),z0=10*z+5+2.4*sin(seed*151)
      const base=surfaceAt(x0,z0)
      if (!base || base.y>85 || base.y<.36 || Math.abs(eye.y-base.y)>26) continue
      if (base.y>4 && (seed>.235 || base.grass<.33)) continue
      const count=3+Math.floor(4*((seed*107)%1))
      for(let i=0;i<count;i++){
        const s=(seed*153.4+i*.618034)%1
        const a=TAU*s, b=t*(.47+.22*s)+43*s
        const u=x0+3.2*cos(a)+.88*sin(b)+.23*cos(2.47*b)
        const w=z0+2.6*sin(a)+1.03*cos(.91*b)+.27*sin(2.22*b)
        if ((u>-175&&u<-43&&w>3&&w<111) || (Math.abs(u)<53&&Math.abs(w-53)<7)
          || Math.hypot(u+135,w+105)<48 || Math.hypot(u-170,w+23)<9 || Math.hypot(u-310,w-145)<11) continue
        const land=surfaceAt(u,w)
        if (!land || land.y<.36 || (land.y>1.1 && land.grass<.13)) continue
        pos.set(u,land.y+.71+.81*s+.22*sin(1.63*b)+.11*cos(b*3.28),w)
        const d=eye.distanceTo(pos)
        if (d>=35 || d<.45) continue
        const pulse=smoothstep(sin(t*(1.57+.69*s)+s*53+.35*sin(1.5*b)),.02,.97)
        const strength=night*pulse*smoothstep(d,.45,2.)*(1-smoothstep(d,14,35))
          *smoothstep(land.grass,.13,.49)*(1-smoothstep(Math.abs(eye.y-land.y),9,20))
        if (strength<.001) continue
        points.setXYZ(n,pos.x,pos.y,pos.z)
        light.setXY(n++,strength,s)
      }
    }
    field.visible=n>0
    g.setDrawRange(0,n)
    if (n) points.needsUpdate=light.needsUpdate=true
  }
}

export function createWildlife(scene,surfaceAt,habitat) {
  const group = new THREE.Group()
  group.name = 'Wildlife'
  scene.add(group)
  const daylight = new THREE.Group()
  group.add(daylight)
  const birds = soar(daylight,surfaceAt,habitat), meadow = nearGround(daylight,surfaceAt)
  const dusk = fireflies(group,surfaceAt)
  return {update(timeSeconds,night,camera) {
    if (timeSeconds?.isCamera) [timeSeconds,night,camera]=[night,0,timeSeconds]
    const birdActivity = 1-smoothstep(night,.32,.82)
    daylight.visible=birdActivity>0
    if(daylight.visible){
      birds(camera,timeSeconds,birdActivity)
      meadow(camera,timeSeconds,1-smoothstep(night,.08,.52))
    }
    dusk(camera,timeSeconds,night)
  }}
}
