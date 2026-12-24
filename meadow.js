import {sightlineGLSL} from './meadowDrifts.js';
import * as THREE from 'three'
import { addHerbs } from './botany.js'
import { foliageUniforms,windGLSL,lightGLSL } from './foliage.js'
import {traceUniforms,traceGLSL} from './swardTracks.js'

// The three layers of grass coexist. As the camera approaches, finer blades
// grow in between the existing tufts without replacing their silhouettes.
const CELL = 5, TAU = Math.PI * 2
const clamp = v => Math.max(0, Math.min(1, v))
function randomSequence(seed) {
  let n = seed | 0
  return () => {
    n = n + 0x6D2B79F5 | 0
    let r = Math.imul(n ^ n >>> 15, n | 1)
    r ^= r + Math.imul(r ^ r >>> 7, r | 61)
    return ((r ^ r >>> 14) >>> 0) * 2.3283064365386963e-10
  }
}

// Wing offsets let the more distant ribbons broaden by a few centimeters.
// The normals describe the rounded leaf surface, independent of winding.
function plant(start, end) {
  const positions = [], normals = [], colors = [], growth = [], wings = [], indices = []
  function point(x, y, z, nx, nz, rgb, length = -1, flex = y*y, wx = 0, wz = 0) {
    const id = positions.length / 3
    positions.push(x, y, z)
    normals.push(nx, 1, nz)
    colors.push(...rgb)
    growth.push(start, end, length, flex)
    wings.push(wx, wz)
    return id
  }
  function tri(a, b, c) { indices.push(a, b, c) }
  function strip(a, b) { indices.push(a, a+1, b, b, a+1, b+1) }
  function finish() {
    const g = new THREE.InstancedBufferGeometry()
    g.setIndex(indices)
    for (const [k, a, size] of [['position',positions,3], ['normal',normals,3],
      ['color',colors,3], ['growth',growth,4], ['wing',wings,2]]) {
      g.setAttribute(k, new THREE.Float32BufferAttribute(a, size))
    }
    return g
  }
  return { point, tri, strip, finish }
}

function tuft(lod, start, end) {
  const { point, tri, strip, finish } = plant(start, end)
  const rand = randomSequence(2247 + 713 * lod)
  const count = [7,7,6][lod], sections = lod ? 2 : 3
  for (let i=0; i<count; ++i) {
    const a = (i + rand()*.72) * TAU / count
    const dx = Math.cos(a), dz = Math.sin(a)
    const h = .225 + .17*rand() + .045*lod
    const lean = (.18 + .52*rand()) * h
    const root = .018 + rand()*.027
    const width = (.006 + rand()*.0065) * (1 + .24*lod)
    const twist = 1.4*rand() - .7, value = .87 + rand()*.22
    let prev
    for (let j=0; j<=sections; ++j) {
      const t = j/sections, reach = root + lean*(.24*t + .76*t*t)
      const y = h*t + lean*.29*Math.sin(Math.PI*t)
      const x = dx*reach, z = dz*reach
      const tilt = .28 + t*.20
      if (j === sections) {
        const tip = point(x, y, z, dx*tilt, dz*tilt, [value*1.1, value, value*.79], t, 1.72*y*y)
        tri(prev, prev+1, tip)
      } else {
        const w = width * (1 - t*t*.76), r = a + twist*t
        for (const s of [-1,1]) {
          const wx = -Math.sin(r)*w*s, wz = Math.cos(r)*w*s
          const brightness = value * (1 + s*.065)
          const id = point(x+wx, y, z+wz, dx*tilt - dz*s*.22, dz*tilt + dx*s*.22,
            [brightness, brightness, brightness], t, 1.72*y*y, wx, wz)
          if (s === -1) {
            if (j) strip(prev, id)
            prev = id
          }
        }
      }
    }
    // A few of the taller stalks bear a honey-colored panicle.
    if (i === 0 && lod === 1) {
      const x = dx*(root+lean), z = dz*(root+lean), k = h+.144
      const p = point(x-.004,h-.012,z,0,0,[.24,.24,.056],-1,1.72*h*h)
      point(x+.004,h-.012,z,0,0,[.24,.24,.056],-1,1.72*h*h)
      point(x+.03*dx-.013,k-.062,z+.03*dz,.3,0,[.68,.45,.12],-1,1.72*(k-.062)**2)
      point(x+.03*dx+.013,k-.062,z+.03*dz,-.3,0,[.83,.62,.2],-1,1.72*(k-.062)**2)
      point(x+.048*dx,k,z+.048*dz,.2,0,[.94,.77,.34],-1,1.72*k*k)
      strip(p, p+2)
      tri(p+2,p+3,p+4)
    }
  }
  return finish()
}

// Each blossom shares one bend weight so its petals move with the stalk.
function blossoms(poppy) {
  const { point, tri, strip, finish } = plant(17, 34)
  const petals = poppy ? 6 : 10
  const rim = poppy ? [.91,.071,.03] : [1,.96,.81]
  const heart = poppy ? [.14,.022,.036] : [.96,.43,.027]
  const inner = poppy ? [.51,.022,.009] : [.84,.64,.24]
  const stem = [.11,.21,.034]
  for (let n=0; n<3; ++n) {
    const angle = n * 2.4, dx = Math.cos(angle), dz = Math.sin(angle)
    const h = [.51,.406,.59][n], reach = [.117,.145,.07][n]
    const x = dx*reach, z = dz*reach, bend = .84*h*h
    const stalk = point(-dz*.005,0,dx*.005,0,0,[.021,.042,.008])
    point(dz*.005,0,-dx*.005,0,0,[.021,.042,.008])
    point(x-dz*.003,h,z+dx*.003,dx*.4,dz*.4,stem,-1,bend)
    point(x+dz*.003,h,z-dx*.003,dx*.4,dz*.4,stem,-1,bend)
    strip(stalk,stalk+2)
    for (const sign of [-1,1]) {
      const t = .45 + sign*.1
      const leaf = point(x*t,h*t,z*t,dx,dz,stem,-1,bend*t)
      point(x*t+.024*dx-.054*dz*sign,h*t+.053,z*t+.024*dz+.054*dx*sign,
        dx*.45,dz*.45,[.17,.24,.053],-1,bend*t)
      point(x*t-.012*dx-.054*dz*sign,h*t+.053,z*t-.012*dz+.054*dx*sign,
        -dx*.3,-dz*.3,[.077,.15,.013],-1,bend*t)
      point(x*t-.114*dz*sign,h*t+.069,z*t+.114*dx*sign,dx*.3,dz*.3,stem,-1,bend*t)
      tri(leaf,leaf+1,leaf+2)
      tri(leaf+1,leaf+2,leaf+3)
    }
    const center = point(x,h+.015,z,dx*.39,dz*.39,heart,-1,bend)
    for (let i=0; i<petals; ++i) {
      const a = i*TAU/petals, u = Math.cos(a), v = Math.sin(a)
      const radius = (poppy ? .059 : .047) - .004*n
      const w = radius * (poppy ? .65 : .235)
      const lift = (poppy ? .024 : .001) - (u*dx + v*dz)*radius*.38 + .003*Math.cos(i*4)
      const petal = point(x+u*.016,h+.004,z+v*.016,u*.32,v*.32,inner,-1,bend)
      const next = center+1+4*((i+1)%petals)
      tri(center, petal, next)
      point(x+u*radius-v*w,h+lift,z+v*radius+u*w,dx*.37-v*.32,dz*.37+u*.32,rim,-1,bend)
      point(x+u*radius+v*w,h+lift,z+v*radius-u*w,dx*.37+v*.35,dz*.37-u*.35,rim,-1,bend)
      point(x+u*radius*1.19,h+lift+.002,z+v*radius*1.19,dx*.52,dz*.52,rim,-1,bend)
      tri(petal,petal+1,petal+2)
      tri(petal+1,petal+2,petal+3)
    }
  }
  return finish()
}

function bracken() {
  const { point, tri, strip, finish } = plant(13, 28)
  for (let n=0; n<6; ++n) {
    const a = n*2.4, dx = Math.cos(a), dz = Math.sin(a)
    const length = .42+.12*Math.sin(n*4), crown = .39+.11*Math.cos(n*4)
    let prev
    for (let j=0; j<=9; j++) {
      const t = j/9, r = .02 + length*t*t
      const h = crown*Math.sin(2.15*t), x = r*dx, z = r*dz
      const flex = .22*t, w = .081*Math.sin(t*Math.PI)
      const base = [.028+t*.076,.045+t*.182,.009+t*.018]
      const id = point(x-dz*.006,h,z+dx*.006,0,0,base,-1,flex)
      point(x+dz*.006,h,z-dx*.006,0,0,base,-1,flex)
      if (j) strip(prev,id)
      prev = id
      if (j < 2 || j === 9) continue
      for (const side of [-1,1]) {
        const u = dx*.56 - dz*side, v = dz*.56 + dx*side
        const k = point(x+u*w,h+.039,z+v*w,-u*.29,-v*.29,[.14,.27,.043],-1,flex+.008)
        const l = point(x+u*w*.55+dx*.023,h+.033,z+v*w*.55+dz*.023,
          u*.32,v*.32,[.075,.2,.032],-1,flex+.008)
        const m = point(x+dx*.022,h+.013,z+dz*.022,dx,dz,base,-1,flex)
        tri(id,k,l)
        tri(id,m,l)
      }
    }
  }
  return finish()
}

function foliageMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, foliageUniforms,traceUniforms)
    const varyings='varying vec3 vFescueRest; varying vec2 vFescueLight;\n'
    shader.vertexShader = windGLSL + traceGLSL + 'uniform vec4 animalEye; uniform float elderCinema;\n' + sightlineGLSL + varyings + shader.vertexShader.replace('#include <common>', `
      #include <common>
      attribute vec4 rootSize;
      attribute vec4 rotationColor;
      attribute vec4 growth;
      attribute vec2 wing;
    `).replace('#include <beginnormal_vertex>', `
      float dist = distance(elderEye, rootSize.xyz);
      float detail = elderReach * (.95 + .05*rotationColor.x);
      float open = 1.0 - smoothstep(growth.x, growth.y, dist/detail);
      mat2 yaw = mat2(rotationColor.x, rotationColor.y, -rotationColor.y, rotationColor.x);
      vec3 sprig = position;
      sprig.xz = yaw * (sprig.xz + wing * (0.047 * min(dist, 42.0)));
      vFescueRest=rootSize.xyz + sprig * rootSize.w;
      vec2 wind = elderWind(rootSize.xyz);
      vec2 bend = .438*wind;
      sprig.xz += growth.w * bend;
      sprig.y -= .68 * dot(bend,bend) * growth.w;
      vec3 objectNormal = normal;
      objectNormal.xz = yaw * normal.xz - bend * (.42+min(.8,growth.w));
      float lengthFraction = growth.z;
      float tip = lengthFraction >= 0. ? lengthFraction : smoothstep(.02,.27,position.y);
      vFescueLight = vec2(.38+.59*tip, tip * fract(rotationColor.z)*1.37*open);
      if (lengthFraction >= 0.) {
        float tint = floor(rotationColor.z)/255.;
        vec3 biome = mix(vec3(.084, .127, .038), vec3(.238, .246, .039), min(1., tint*2.));
        biome = mix(biome, vec3(.48,.323,.089), max(0., tint*2.-1.));
        // Darken the packed roots, then lift the sun-facing tips.
        vec3 rootShade = vec3(.32,.39,.23);
        vec3 tips = vec3(1.57,1.72,1.09) + .34*wind.x;
        vColor.xyz *= biome * mix(rootShade, tips, lengthFraction);
      }
      vColor.xyz *= rotationColor.w;
    `).replace('#include <begin_vertex>', `
      if(trackFrame.w>.0){
        // In the showcase meadow the seed bank is supplied by the longer
        // sward. Preserve authored wildflowers and woodland beds elsewhere.
        if(elderCinema>.5)open*=smoothstep(44.,76.,length(rootSize.xz-vec2(-200.,810.)));
        vec4 contact=readTracks(rootSize.xz);
        sprig.y*=1.-max(.83*contact.z,.91*contact.w);
        sprig.xz+=contact.xy*.32*tip;
      }
      // Bend foreground blades along the animal camera's short sightline.
      vec3 clearance=animalClearance(rootSize);
      sprig.y*=1.-clearance.z;
      sprig.xz+=clearance.xy*tip;
      vec3 transformed = rootSize.xyz + sprig * (rootSize.w * open);
    `)
    shader.fragmentShader = lightGLSL + varyings + shader.fragmentShader.replace('#include <normal_fragment_begin>', `
      #include <normal_fragment_begin>
      normal *= faceDirection;
    `).replace('#include <opaque_fragment>', `
      outgoingLight=elderLeafLight(outgoingLight,diffuseColor.rgb,normal*mat3(viewMatrix),vFescueRest,vFescueLight.x,vFescueLight.y);
      #include <opaque_fragment>
    `)
  }
  return m
}

// Distribute clumps over a jittered grid in each cell. Both the positions and
// the bloom patches regenerate identically after flying to a different coast.
const emptyCover = new Float32Array(0)
function populate(cell, layer, surfaceAt, ecology) {
  const { x, z } = cell, { grid, id, beds } = layer
  const cx = CELL*(x+.5), cz = CELL*(z+.5)
  const native = beds && !beds.some(([u,v,rx,rz]) => ((cx-u)/(rx+4))**2 + ((cz-v)/(rz+4))**2 < 1)
  const fit = layer.fit
  // Painted drifts are seed sources. Suitable patches can naturalise beyond
  // them, with the same terrain and path exclusions as ordinary grasses.
  if (native) {
    const spread = .19*Math.sin(cx*.064+cz*.139+id*17)+.16*Math.sin(cz*.17-cx*.086+id*4)
    if (fit(cell.site)+spread < 1.075) return emptyCover
  }
  const rng = randomSequence(Math.imul(x,73856093) ^ Math.imul(z,19349663) ^ Math.imul(id+1,83492791))
  const site={}
  const out = new Float32Array(grid*grid*8)
  let i = 0
  for (let a=0; a<grid; ++a) for (let b=0; b<grid; ++b) {
    const u = CELL*(x + (a+rng())/grid), v = CELL*(z + (b+rng())/grid)
    if (id >= 3) {
      // Species-specific drifts with irregular, soft edges.
      const wave = Math.sin(u*.41+id*9 + 1.3*Math.sin(v*.38))
        + Math.cos(v*.76 + .22*u+id*11) + .56*Math.sin(v*1.9+2.1*u)
      if (wave < .86 + .92*rng()) continue
    }
    const s = surfaceAt(u, v)
    if (!s || !(s.grass>0) || !Number.isFinite(s.y)) continue
    ecology.sample(u,v,site)
    const habitat=clamp(fit(site))
    const density=native?.61*habitat:id<3?.55+.53*habitat:beds?.47+.69*habitat:.12+.98*habitat
    if(s.grass*density <= rng())continue
    if (id===5 && s.tint > .47 + rng()*.27) continue
    const patch = .5 + .25*Math.sin(.68*u+.18*v+1.4*Math.sin(.31*v)) + .25*Math.cos(.57*v-.31*u)
    const scale = (.63 + .54*patch + rng()*.36) * (.64 + .36*s.grass) * (.81+.235*habitat)
    const angle = rng()*TAU
    out[i++] = u
    out[i++] = s.y - .039
    out[i++] = v
    out[i++] = scale
    out[i++] = Math.cos(angle)
    out[i++] = Math.sin(angle)
    // Quantised pigment and continuous moisture share one instance float.
    const tint=clamp(s.tint + (patch-.5)*.21 + (rng()-.5)*.12 + (.4-site.moisture)*.21)
    out[i++] = Math.round(tint*255) + .31 + .66*site.moisture
    out[i++] = .86 + rng()*.26
  }
  // A subarray would retain the entire staging grid for a sparse patch.
  return !i ? emptyCover : i===out.length ? out : out.slice(0,i)
}

// Suitability by growth habit. Altitude and slope favour low alpine cover,
// damp shade favours ferns and bells, salt-tolerant grasses follow the shore.
const pasture=s=>1-.49*s.altitude-.48*s.slope-.47*Math.abs(s.moisture-.48)-.39*(1-s.sun)
const bank=s=>.31+.59*s.moisture+.29*s.water-.35*s.slope-.23*s.altitude
const shade=s=>.18+.57*(1-s.sun)+.69*s.moisture-.21*s.slope
const sun=s=>.23+.82*s.sun-.53*Math.abs(s.moisture-.33)-.53*s.altitude-.28*s.slope
const scrub=s=>.05+.64*s.altitude+.42*s.sun+.21*s.slope-.27*s.moisture
const dune=s=>Math.min(1,s.water*1.86)*clamp(1.13-14*s.altitude)*(.41+.79*s.sun-.26*s.slope)
const habitatFor={
  'Wild oats':sun,'Bentgrass':s=>Math.max(bank(s),pasture(s)*.96),
  'Field poppies':sun,'Bracken':shade,'Lavender':sun,'Cornflowers':sun,
  'Buttercups':bank,'White clover':pasture,'Foxgloves':shade,
  'Woodland bluebells':shade,'Hart’s tongue ferns':shade,
  'Ling heather':scrub,'Flowering gorse':scrub,'Alpine starwort':scrub,
  'Sea thrift':dune,'Marram grass':dune
}

export function createMeadow(scene, surfaceAt, ecology) {
  const group = new THREE.Group()
  group.name = 'Ground cover'
  scene.add(group)
  const material = foliageMaterial()
  const layers = []
  function addLayer(name, geometry, radius, grid, beds) {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = name
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    mesh.visible = false
    group.add(mesh)
    // Capacity covers a full disc even for a near-vertical field of view.
    const capacity = Math.ceil(Math.PI * ((1.18*radius/CELL + 1.5)*grid)**2)
    const data = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity*8), 8)
    data.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('rootSize', new THREE.InterleavedBufferAttribute(data,4,0))
    geometry.setAttribute('rotationColor', new THREE.InterleavedBufferAttribute(data,4,4))
    geometry.instanceCount = 0
    layers.push({mesh, data, radius, grid, beds, fit:habitatFor[name]||pasture, id: layers.length})
  }
  addLayer('Fescue', tuft(0,8,15), 15, 13)
  addLayer('Wild oats', tuft(1,17,31), 31, 10)
  addLayer('Bentgrass', tuft(2,30,55), 55, 8)
  addLayer('Oxeye daisies', blossoms(false), 34, 5)
  addLayer('Field poppies', blossoms(true), 34, 4)
  addLayer('Bracken', bracken(), 28, 5)
  addHerbs(plant,addLayer)

  const cells = new Map(), clip = new THREE.Matrix4(), frustum = new THREE.Frustum()
  const nearby = [], bounds = new THREE.Sphere()
  const lastPos = new THREE.Vector3(Infinity,Infinity,Infinity)
  const lastRot = new THREE.Quaternion()
  let lastZoom, lastReach,lastQuality
  function update(camera, reach, quality) {
    const pos = camera.position
    if (quality===lastQuality && reach===lastReach && lastPos.distanceToSquared(pos) < .025 &&
      Math.abs(lastRot.dot(camera.quaternion)) > .999993 && lastZoom === camera.projectionMatrix.elements[0]) return
    lastPos.copy(pos)
    lastQuality=quality
    lastReach=reach
    lastRot.copy(camera.quaternion)
    lastZoom = camera.projectionMatrix.elements[0]
    camera.updateMatrixWorld()
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(clip)
    const ix = Math.floor(pos.x/CELL), iz = Math.floor(pos.z/CELL)
    if (cells.size > 1200) {
      for (const [key,c] of cells) if (Math.abs(c.x-ix)>15 || Math.abs(c.z-iz)>15) cells.delete(key)
    }
    nearby.length = 0
    const horizon=55*reach, span=Math.ceil((horizon+4)/CELL)
    for (let x=ix-span; x<=ix+span; ++x) for (let z=iz-span; z<=iz+span; ++z) {
      const u = (x+.5)*CELL, v = (z+.5)*CELL
      const flatDist = (u-pos.x)**2+(v-pos.z)**2
      if (flatDist > (horizon+4)**2) continue
      const key = (x<<16) | (z & 65535)
      let c = cells.get(key)
      if (!c) {
        const s = surfaceAt(u,v)
        c = {x,z,y:s?.y ?? -100, site:ecology.sample(u,v),cover:[]}
        cells.set(key,c)
      }
      bounds.center.set(u,c.y+.25,v)
      bounds.radius = 7
      if (!frustum.intersectsSphere(bounds)) continue
      c.minDistance = Math.max(Math.sqrt(flatDist)-3.54, Math.sqrt(flatDist+(c.y-pos.y)**2)-7)
      if (c.minDistance < horizon) nearby.push(c)
    }
    for (const layer of layers) {
      if (quality===3 && (layer.id<3||Math.hypot(pos.x+200,pos.z-810)+layer.radius*reach<44)) {
        layer.mesh.visible=false
        continue
      }
      const { data, id, mesh } = layer, radius=layer.radius*reach, max = radius*radius
      let j = 0
      for (const c of nearby) {
        if (c.minDistance >= radius) continue
        const buffer = c.cover[id] ??= populate(c,layer,surfaceAt,ecology)
        if(!buffer.length)continue
        if(c.minDistance+14<radius){
          data.array.set(buffer,j)
          j+=buffer.length
          continue
        }
        for (let i=0; i<buffer.length; i+=8) {
          const dx = buffer[i]-pos.x, dy = buffer[i+1]-pos.y, dz = buffer[i+2]-pos.z
          if (dx*dx+dy*dy+dz*dz >= max) continue
          for (let k=0; k<8; ++k) data.array[j++] = buffer[i+k]
        }
      }
      mesh.visible = j>0
      mesh.geometry.instanceCount = j/8
      if (j) {
        data.clearUpdateRanges()
        data.addUpdateRange(0,j)
        data.needsUpdate = true
      }
    }
  }
  return { update }
}
