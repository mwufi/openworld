import * as T from 'three'
import { beaconArt } from './beacon-art.js'
import { buildLighthouse, makeLift } from './lighthouse.js'
import { landing } from './lighthouse-route.js'
import { buildHarbor } from './harbor.js'
import { buildVillage } from './village.js'
import { visibility, viewCuller } from './visibility.js'
import { openings } from './opening.js'
import { blueprintScene } from './blueprint.js'

// A single static mesh keeps the little individual stones, petals, and
// architectural details cheap to render next to the second WebGL context.
function bake(group, filters) {
  const ends = []
  group.updateMatrixWorld()
  const vertex = new T.Vector3(),
    normal = new T.Matrix3()
  // The whole coast is built once per player. Keep only one copy of each
  // vertex instead of growing three JS arrays and converting them afterward.
  let count = 0
  group.traverse((o) => {
    if (o.isMesh) count += (o.geometry.index || o.geometry.attributes.position).count
  })
  const positions = new Float32Array(3 * count)
  const colors = new Float32Array(3 * count)
  const normals = new Float32Array(3 * count)
  let offset = 0
  group.traverse((o) => {
    if (!o.isMesh) return
    const {
      index,
      attributes: { position, normal: n },
    } = o.geometry
    const color = o.material.color
    normal.getNormalMatrix(o.matrixWorld)
    for (let i = 0; i < (index || position).count; i++) {
      const k = index ? index.getX(i) : i
      vertex.fromBufferAttribute(position, k).applyMatrix4(o.matrixWorld)
      vertex.toArray(positions, offset)
      vertex.fromBufferAttribute(n, k).applyNormalMatrix(normal)
      vertex.toArray(normals, offset)
      color.toArray(colors, offset)
      offset += 3
    }
    ends.push(offset / 3)
  })
  const geometry = new T.BufferGeometry()
  for (const [name, data] of Object.entries({ position: positions, color: colors, normal: normals })) {
    geometry.setAttribute(name, new T.BufferAttribute(data, 3))
  }
  if (filters) filters.push(visibility(geometry, ends))
  return new T.Mesh(geometry, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }))
}

export function coast(canvas, secondArch = false) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: !secondArch,
    alpha: secondArch,
    powerPreference: 'high-performance',
  })
  renderer.setClearColor(0x9adcf3, 1)
  const scene = new T.Scene()
  // For an incoming view the eye is still outside the village. Cut the
  // scene at the entrance, even if the eye is inside a house or lighthouse.
  const entrance = new T.Plane(new T.Vector3(0, 0, 1), 10000)
  if (secondArch) renderer.clippingPlanes = [entrance]
  const camera = new T.PerspectiveCamera(62, 1, 0.015, 310)
  scene.fog = new T.FogExp2(0xfff5de, 0.013)
  let seed = 449
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const pick = (a) => a[Math.floor(rand() * a.length)]
  const tau = Math.PI * 2
  const staticSet = new T.Group(),
    far = new T.Group()
  const shapes = {
    box: new T.BoxGeometry(),
    rock: new T.DodecahedronGeometry(1, 0),
    clump: new T.IcosahedronGeometry(1, 0),
    ball: new T.DodecahedronGeometry(1, 1),
    tip: new T.ConeGeometry(1, 1, 6),
    pole: new T.CylinderGeometry(1, 1, 1, 10),
    pot: new T.CylinderGeometry(1, 0.66, 1, 10),
  }
  const mats = new Map()
  function add(shape, color, x, y, z, w, h, d, group = staticSet) {
    if (!mats.has(color)) mats.set(color, new T.MeshLambertMaterial({ color }))
    const obj = new T.Mesh(shapes[shape] || shape, mats.get(color))
    obj.position.set(x, y, z)
    obj.scale.set(w, h, d)
    group.add(obj)
    return obj
  }
  function box(...a) {
    return add('box', ...a)
  }
  function boulder(...a) {
    const obj = add('rock', ...a)
    obj.rotation.y = rand() * tau
    return obj
  }
  const ambient = new T.HemisphereLight(0xfff9ed, 0xf3ac8d, 1.7)
  scene.add(ambient)
  const sun = new T.DirectionalLight(0xfff1d2, 2.0)
  sun.position.set(8, 13, 5)
  sun.target.position.set(0, 0, 2)
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 0.5, far: 43 })
  if (secondArch) {
    // Keep the light direction fixed while extending the shadow to both piers.
    sun.target.position.set(14, 0, 11)
    sun.position.set(44.4, 49.4, 22.4)
    Object.assign(sun.shadow.camera, { left: -31, right: 31, top: 31, bottom: -31, far: 102 })
  }
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.018
  sun.shadow.bias = -0.00028
  sun.shadow.radius = 3
  sun.castShadow = true
  scene.add(sun, sun.target)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.BasicShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true

  const sky = new T.Mesh(
    new T.SphereGeometry(230, 36, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      uniforms: { dusk: { value: 0 } },
      depthWrite: false,
      vertexShader: `
      varying vec3 dir;
      void main(){dir = position;gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);}
    `,
      fragmentShader: `
      varying vec3 dir;
      uniform float dusk;
      void main(){
        vec3 v = normalize(dir);
        vec3 c = mix(vec3(1.,.923,.757), vec3(.47,.851,.97), smoothstep(-.11,.23,v.y));
        c = mix(c, vec3(.085,.512,.92), smoothstep(.12,.75,v.y));
        c += vec3(.26,.118,.01)*pow(max(0.,dot(v,normalize(vec3(.92,.46,-.48)))),6.);
        if (dusk > 0.) {
          vec3 horizon = mix(vec3(1.,.54,.28), vec3(.91,.29,.47), smoothstep(.01,.24,v.y));
          vec3 evening = mix(horizon,vec3(.26,.14,.53),smoothstep(.12,.54,v.y));
          evening = mix(evening,vec3(.06,.055,.19),smoothstep(.44,.92,v.y));
          float sun = distance(v,normalize(vec3(.375,.165,-.86)));
          evening += vec3(.55,.41,.03)*exp(-sun*5.5);
          evening = mix(evening,vec3(1.,.97,.64),1.-smoothstep(.083,.087,sun));
          c=mix(c,evening,dusk);
        }
        gl_FragColor = vec4(c,1.);
      }`,
    }),
  )
  if (secondArch) sky.renderOrder = 1
  scene.add(sky)
  // Long sunlit cloud banks, distant blue cliffs, a few little islands.
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4,
      x = 67 * Math.cos(a),
      z = 67 * Math.sin(a),
      y = 8 + rand() * 22
    for (let j = -4; j < 5; j++) {
      const q = (5 - Math.abs(j)) * 0.87
      add(
        secondArch ? 'rock' : 'ball',
        0xfffef7,
        x + j * 2.6,
        y + q * 0.44,
        z + rand() * 1.5,
        3 + rand() * 2,
        1 + rand() * q,
        3.1,
        far,
      )
    }
    boulder(0xfffcf5, x + 2, y - 0.5, z, 16, 0.87, 5, far)
  }
  for (let i = 0; i < 76; i++) {
    const a = i * 2.4,
      r = (secondArch && Math.cos(a) > 0.6 ? 95 : 48) + rand() * 47
    const x = r * Math.cos(a),
      z = r * Math.sin(a)
    const h = 6 + rand() * 9
    boulder(pick([0x7195bf, 0x81a3bb, 0x8297c0]), x, -6, z, 9 + rand() * 12, h, 12, far)
  }
  for (const [x, z, r] of [
    [24, -23, 5],
    [29, -21, 3],
    [-15, -22, 6],
    [-6, -40, 7],
    [29, 23, 9],
    [12, 42, 7],
  ]) {
    boulder(0xb68c72, x, -4.2, z, r, r * 1.05, r, far)
    boulder(0x8cac54, x, r * 0.7 - 4, z, r * 0.88, r * 0.48, r * 0.82, far)
    for (let j = 0; j < 4; j++) {
      const k = rand() * r * 0.8
      boulder(0x49765c, x + k - 1, r * 0.97 - 3.9, z + k * 0.2, 0.56, rand() * 2 + 1, 0.47, far)
    }
  }
  const sea = new T.Mesh(new T.PlaneGeometry(370, 370), new T.MeshBasicMaterial({ color: 0x35c5d2 }))
  sea.rotation.x = -Math.PI / 2
  sea.position.y = -3.9
  scene.add(sea)
  for (let i = 0; i < 470; i++) {
    const x = rand() * 94 - 47,
      z = rand() * 94 - 47
    boulder(
      pick([0x1aa7c4, 0x57d5dc, 0xfff7df, 0x289fc8, 0x64f5eb]),
      x,
      -3.875,
      z,
      0.15 + rand() * 1.6,
      0.028,
      0.08,
      far,
    )
  }
  for (const [x, z, s] of [
    [12, -8, 1],
    [21, -14, 0.52],
    [-10, -14, 1.2],
    [28, 5, 1.1],
    [18, 23, 0.87],
  ]) {
    if (secondArch && (x === 12 || x === 28)) continue
    const y = -3.82
    add('pot', 0x8a4432, x, y, z, 1.23 * s, 0.47 * s, 0.39 * s, far)
    add('pole', 0x854c30, x, y + 1.63 * s, z, 0.039 * s, 3.26 * s, 0.039 * s, far)
    for (const side of [1, -1]) {
      let tri = new T.BufferGeometry()
      tri.setAttribute(
        'position',
        new T.Float32BufferAttribute(
          [0.057 * side, 0.4, 0, 1.05 * side, 0.4, 0, 0.057 * side, side === 1 ? 3.13 : 2.53, 0],
          3,
        ),
      )
      tri.computeVertexNormals()
      add(tri, side === 1 ? 0xfff9dc : 0xff8252, x, y, z, s, s, s, far).rotation.y = -0.45
    }
  }

  // Terrace and a path of hand-cut limestone.
  // Divide long surfaces at both door planes. The culler can drop
  // the section containing a preview camera before a vertex at w=0
  // on the virtual eye plane spoils depth interpolation.
  function terrace(color, x, y, z, w, h, length) {
    const low = z - length / 2,
      high = z + length / 2
    if (!secondArch) return box(color, x, y, z, w, h, length)
    for (const [start, end] of [
      [low, 0],
      [0, 12],
      [12, high],
    ]) {
      box(color, x, y, (start + end) / 2, w, h, end - start)
    }
  }
  terrace(0xcda279, -1, -1.1, 5, 20, 2, 20)
  terrace(0x96b945, -1, -0.096, 5, 19.88, 0.17, 19.86)
  const stones = [0xf6d9af, 0xf9e1bc, 0xefd0a5, 0xf4d3a2, 0xf5dbb7, 0xffe5c3]
  terrace(0xd9aa79, 0, -0.05, 7.1, 4.4, 0.111, 14.25)
  for (let j = 0; j < 17; j++) {
    let x = -2.19
    while (x < 2.18) {
      let w = 0.68 + rand() * 1.16
      if (2.19 - x - w < 0.53) w = 2.19 - x
      const y = 0.013 + rand() * 0.008
      box(pick(stones), x + w / 2, y - 0.06, j * 0.84 + 0.426, w - 0.024, 0.12, 0.817)
      x += w
    }
    for (const s of [-1, 1]) {
      const stud = rand() < 0.56
      if (secondArch && s === 1 && j >= 5 && j <= 8) continue
      box(0xf2c791, s * 2.31, 0.01, 0.42 + j * 0.84, 0.21, 0.083, 0.813)
      if (stud) box(0xffedbf, s * 2.31, 0.058, 0.42 + j * 0.84, 0.115, 0.015, 0.115).rotation.y = Math.PI / 4
    }
  }
  for (const z of [-1.7, 13.6]) {
    box(0xe2ba88, -1, 0.18, z, 20, 0.49, 0.59)
    box(0xffe0af, -1, 0.48, z, 20, 0.14, 0.73)
  }
  for (const x of [8.1, -10.1]) {
    const gap = secondArch && x > 0
    for (const z of gap ? [1.2, 10.8] : [6]) {
      const length = gap ? 5.9 : 15.5
      box(0xe4b986, x, 0.16, z, 0.58, 0.5, length)
      box(0xffe2b8, x, 0.465, z, 0.7, 0.16, length + 0.1)
    }
    for (const z of gap ? [-1.6, 1.4, 3.8, 8.2, 10.4, 13.4] : [-1.6, 1.4, 4.4, 7.4, 10.4, 13.4]) {
      box(0xffd9a1, x, 0.43, z, 0.67, 0.86, 0.67)
      box(0xffe4b6, x, 0.91, z, 0.84, 0.13, 0.84)
    }
  }
  // A landmark directly visible through the arch on the return trip.
  const lightX = 0.6,
    lightZ = 29
  add('rock', 0x957772, lightX, -3, lightZ, 6.1, 3.85, 5.3, far)
  add('rock', 0x74995a, lightX, -0.39, lightZ, 4.98, 1.78, 4.6, far)
  for (let j = 0; j < 5; j++) {
    const r = 1.5 - j * 0.12
    add(
      new T.CylinderGeometry(r - 0.12, r, 1.36, 16),
      j % 2 ? 0xe74731 : 0xfff6db,
      lightX,
      1.76 + j * 1.36,
      lightZ,
      1,
      1,
      1,
      far,
    )
    box(0x2c4263, lightX, 1.69 + j * 1.36, lightZ - r + 0.036, 0.29, 0.53, 0.09, far)
  }
  const lantern = (radius, y, height, c) => add('pole', c, lightX, y, lightZ, radius, height, radius, far)
  lantern(1.53, 8, 0.32, 0xffecd4)
  lantern(1.49, 8.73, 0.085, 0x395979)
  lantern(0.83, 8.95, 1.61, 0xffd14f)
  lantern(0.97, 9.75, 0.14, 0x395979)
  for (let i = 0; i < 12; i++) {
    const a = (i * tau) / 12
    for (const r of [0.86, 1.43]) {
      const height = r > 1 ? 0.61 : 1.55
      add(
        'pole',
        0x273b62,
        lightX + r * Math.sin(a),
        8.13 + height / 2,
        lightZ + r * Math.cos(a),
        0.045,
        height,
        0.045,
        far,
      )
    }
  }
  add('tip', 0xe85441, lightX, 10.38, lightZ, 1.33, 1.15, 1.33, far)
  lantern(0.062, 11.26, 1.14, 0x805132)
  box(0xff6551, lightX - 0.46, 11.62, lightZ, 0.9, 0.48, 0.045, far)
  buildVillage(staticSet)
  if (secondArch) {
    buildHarbor(staticSet)
    buildLighthouse(staticSet)
    // Blue glazed borders lead from the arches to the compass in the square.
    box(0xd9aa79, 5.56, -0.04, 6, 6.72, 0.091, 3.38)
    for (let i = 0; i < 8; i++) {
      const x = 2.2 + (i + 0.5) * 0.84
      for (let j = 0; j < 4; j++) {
        box(stones[(i + j * 2) % stones.length], x, -0.039, 4.74 + j * 0.84, 0.823, 0.11, 0.821)
      }
      for (const z of [4.26, 7.74]) {
        box(0x256db5, x, -0.004, z, 0.825, 0.065, 0.135)
        box(0xffdc78, x, 0.035, z, 0.094, 0.016, 0.094).rotation.y = Math.PI / 4
      }
    }
  }
  // The portal. Each voussoir is a wedge, right up to the circular seam.
  const archStart = staticSet.children.length
  const cream = 0xffe1b8,
    gold = 0xd68a35,
    bronze = 0xa55725
  const ring = (inner, outer, start, end, depth, z, col) => {
    const shape = new T.Shape()
    shape.absarc(0, 0, outer, start, end, false)
    shape.absarc(0, 0, inner, end, start, true)
    shape.closePath()
    const geom = new T.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: false,
      curveSegments: Math.ceil((end - start) * 10),
    })
    add(geom, col, 0, 3.1, z, 1, 1, 1)
  }
  ring(1.8, 2.48, 0, Math.PI, 0.48, 0, 0xba7d52)
  for (let i = 0; i < 19; i++) {
    ring(
      1.84,
      2.49,
      (i * Math.PI) / 19 + 0.005,
      ((i + 1) * Math.PI) / 19 - 0.005,
      0.55 + rand() * 0.025,
      0,
      pick(stones),
    )
  }
  for (const [r1, r2, d, c] of [
    [1.81, 1.87, 0.61, gold],
    [1.87, 1.94, 0.65, cream],
    [2.39, 2.43, 0.595, gold],
    [2.48, 2.58, 0.63, cream],
  ]) {
    ring(r1, r2, 0, Math.PI, d, 0, c)
  }
  for (let i = 0; i < 17; i++) {
    const a = ((i + 1) * Math.PI) / 18
    box(gold, 2.165 * Math.cos(a), 3.1 + 2.165 * Math.sin(a), 0.586, 0.094, 0.094, 0.024).rotation.z =
      a + Math.PI * 0.25
  }
  for (const s of [-1, 1]) {
    const x = s * 2.155
    box(cream, x, 1.55, 0.28, 0.71, 3.1, 0.56)
    box(0xe9c498, x, 1.67, 0.59, 0.46, 2.22, 0.1)
    for (const offset of [-0.23, 0, 0.23]) {
      add('pole', 0xffe5b9, x + offset, 1.64, 0.644, 0.081, 2.48, 0.081)
    }
    for (const [y, w, h, d, c] of [
      [0.13, 1.05, 0.26, 0.93, cream],
      [0.34, 0.91, 0.18, 0.84, 0xf3c896],
      [0.47, 0.86, 0.074, 0.81, gold],
      [2.76, 0.82, 0.095, 0.77, gold],
      [2.89, 0.93, 0.17, 0.84, cream],
      [3.04, 1.07, 0.14, 0.93, cream],
    ]) {
      box(c, x, y, d / 2, w, h, d)
    }
    // Offset the gilding from the inner wall to prevent z-fighting at grazing angles.
    box(gold, s * 1.83, 1.55, 0.296, 0.07, 3.1, 0.6)
    for (let i = 0; i < 4; i++) {
      const t = i * 0.14
      box(pick(stones), s * (2.9 + 0.54 * i), 1.2 - i * 0.21, -0.1, 0.55, 2.4 - i * 0.42, 0.62)
      box(cream, s * (2.9 + 0.54 * i), 2.44 - i * 0.42, -0.1, 0.67, 0.15, 0.71)
    }
  }
  box(cream, 0, 5.32, 0.33, 0.61, 0.61, 0.67).rotation.z = Math.PI / 4
  box(bronze, 0, 5.32, 0.7, 0.425, 0.425, 0.09).rotation.z = Math.PI / 4
  box(0xffcf54, 0, 5.32, 0.77, 0.302, 0.302, 0.09).rotation.z = Math.PI / 4
  add('clump', 0x67eed4, 0, 5.32, 0.839, 0.135, 0.212, 0.085)
  const outline = new T.CatmullRomCurve3([
    new T.Vector3(1.8, 0, 0.607),
    ...Array.from(
      { length: 49 },
      (_, i) =>
        new T.Vector3(1.8 * Math.cos((i * Math.PI) / 48), 3.1 + 1.8 * Math.sin((i * Math.PI) / 48), 0.607),
    ),
    new T.Vector3(-1.8, 0, 0.607),
  ])
  const rim = new T.Mesh(
    new T.TubeGeometry(outline, 144, 0.038, 6),
    new T.MeshBasicMaterial({ color: 0xfffee0 }),
  )
  scene.add(rim)
  if (secondArch) {
    // The second exit faces the opposite end of the promenade.
    const up = new T.Vector3(0, 1, 0)
    for (const stone of staticSet.children.slice(archStart)) {
      const copy = stone.clone()
      copy.position.set(-stone.position.x, stone.position.y, 12 - stone.position.z)
      copy.rotateOnWorldAxis(up, Math.PI)
      if (stone.material.color.getHex() === gold)
        copy.material = new T.MeshLambertMaterial({ color: 0xbe5697 })
      staticSet.add(copy)
    }
    const neon = rim.clone()
    neon.rotation.y = Math.PI
    neon.position.z = 12
    neon.material = new T.MeshBasicMaterial({ color: 0xff80ca })
    scene.add(neon)
  }

  function cypress(x, z, h) {
    add('pole', 0x834332, x, h * 0.2, z, 0.14, h * 0.4, 0.14)
    for (let i = 0; i < 5; i++) {
      const r = h * (0.138 - 0.018 * i)
      boulder(
        [0x2a6953, 0x397751, 0x408048, 0x518749, 0x629042][i],
        x + 0.033 * i,
        h * (0.35 + 0.12 * i),
        z,
        r,
        h * 0.21,
        r,
      )
    }
  }
  for (const pos of [
    [-4.3, -0.36, 5.9],
    [-5.16, 0.46, 4.1],
    [3.85, -0.6, 4.36],
    [4.77, -0.78, 3.1],
    [7.15, 1.92, 6.25],
    [7.34, 11, 4.4],
    [-3.8, 12.5, 5],
  ])
    cypress(...pos)
  function leaf(x, y, z, s, c) {
    const o = add('clump', c, x, y, z, s * 0.39, s, s * 0.44)
    o.rotation.z = (rand() - 0.5) * 2.35
    o.rotation.x = (rand() - 0.5) * 1.6
    return o
  }
  const greens = [0x74a938, 0xa7c744, 0x7cba55, 0x55963e, 0xb2c446, 0x498541]
  const petals = [0xff6c52, 0xff3b72, 0xffefbd, 0xffc322, 0xfd5676]
  function shrub(x, y, z, s) {
    boulder(0x53873b, x, y + 0.24 * s, z, 0.73 * s, 0.46 * s, 0.65 * s)
    for (let j = 0; j < 21; j++) {
      const a = rand() * tau
      leaf(
        x + Math.cos(a) * 0.54 * s,
        y + rand() * 0.57 * s,
        z + Math.sin(a) * 0.49 * s,
        (0.22 + rand() * 0.41) * s,
        pick(greens),
      )
    }
  }
  function flowers(x, y, z, s, n, col) {
    for (let j = 0; j < n; j++) {
      const a = rand() * tau,
        r = rand() * 0.6 * s
      const xx = x + r * Math.cos(a),
        zz = z + r * Math.sin(a),
        h = s * (0.24 + rand() * 0.48)
      add('box', 0x679136, xx, y + h / 2, zz, 0.013 * s, h, 0.013 * s)
      leaf(xx + 0.07 * s, y + h * 0.54, zz, 0.137 * s, pick(greens))
      add('clump', col, xx, y + h, zz, s * 0.092, s * 0.073, s * 0.088)
      add('clump', 0xffcf26, xx, y + h + 0.062 * s, zz, 0.048 * s, 0.041 * s, 0.048 * s)
    }
  }
  const plantingStart = staticSet.children.length
  for (const s of [-1, 1]) {
    for (let j = 0; j < 19; j++) {
      const z = rand() * 14,
        x = s * (2.77 + rand() * 1.62)
      const size = 0.52 + rand() * 0.7
      shrub(x, 0, z, size)
      flowers(x, size * 0.38, z, size * 0.9, 7, pick(petals))
    }
    for (let j = 0; j < 14; j++) {
      const x = s * (2.48 + rand() * (s === 1 ? 5 : 2.7))
      shrub(x, 0, rand() * 1.15, 1 + rand() * 0.56)
    }
    for (let i = 0; i < 115; i++) {
      const x = s * (2.25 + rand() * 1.78),
        z = rand() * 14
      for (let j = 0; j < 3; j++) {
        const o = add('tip', pick(greens), x + rand() * 0.19, 0.13, z, 0.058, 0.16 + rand() * 0.27, 0.047)
        o.rotation.z = rand() - 0.5
      }
    }
    for (let j = 0; j < 7; j++) {
      const x = s * (2.28 + rand() * 0.45)
      flowers(x, 0, rand() * 6, 0.7, 8, pick(petals))
    }
    for (const [x, z, size] of [
      [2.32, 1.33, 0.68],
      [2.7, 1.18, 0.87],
      [4.4, 4.7, 0.75],
    ]) {
      add('pot', 0xd86637, s * x, size * 0.44, z, size * 0.43, size * 0.86, size * 0.43)
      add('pole', 0xff9460, s * x, size * 0.825, z, size * 0.49, size * 0.155, size * 0.49)
      add('pole', 0xffd787, s * x, size * 0.64, z, size * 0.414, size * 0.055, size * 0.414)
      shrub(s * x, size * 0.8, z, size * 0.65)
      flowers(s * x, size * 0.88, z, size * 0.77, 10, pick(petals))
    }
    // Flowering vines follow the stonework and spill over the frame.
    for (let j = 0; j < 16; j++) {
      const a = 0.03 + rand() * (s === -1 ? 1.28 : 0.81)
      const r = 2.43 + rand() * 0.19,
        x = s * Math.cos(a) * r,
        y = 3.1 + Math.sin(a) * r
      const length = 0.18 + rand() ** 3 * 1.07
      for (let k = 0; k < length; k += 0.128) {
        const xx = x + Math.sin(k * 9) * 0.075
        leaf(xx, y - k, 0.73, 0.13 + rand() * 0.12, pick(greens))
        if (rand() < 0.32)
          add('clump', pick([0xff6387, 0xff3178, 0xff90ac]), xx + 0.055, y - k, 0.813, 0.088, 0.074, 0.093)
      }
    }
  }
  if (secondArch) {
    // Thin the bed after sowing to keep the seeded flowers elsewhere unchanged.
    const inLane = ({ position: p }) => p.x > 2.2 && p.z > 3.85 && p.z < 8.15
    staticSet.remove(...staticSet.children.slice(plantingStart).filter(inLane))
  }
  const filters = secondArch ? [] : null
  const cull = viewCuller()
  const forward = new T.Vector3()
  const landscape = bake(staticSet, filters)
  landscape.material.side = T.FrontSide
  landscape.castShadow = landscape.receiveShadow = true
  const background = bake(far, filters)
  scene.add(landscape, background)
  const lineFilters = filters ? filters.slice() : null
  const plan = blueprintScene({ sky, sea, landscape, background, rim, staticSet, far, filters: lineFilters })
  const showOpenings = secondArch && openings(scene, plan)
  const elevator = secondArch && makeLift(bake)
  if (elevator) scene.add(elevator)
  const lights = secondArch && beaconArt(scene, sky, sea, sun, ambient)
  let blueprint = false
  const dust = new Float32Array(72 * 3)
  const motes = new T.BufferGeometry()
  motes.setAttribute('position', new T.BufferAttribute(dust, 3))
  const points = new T.Points(
    motes,
    new T.PointsMaterial({ size: 0.034, color: 0xfffee5, transparent: true, opacity: 0.87 }),
  )
  points.frustumCulled = false
  scene.add(points)
  const birds = []
  for (let i = 0; i < 8; i++) {
    const group = new T.Group()
    for (const side of [-1, 1]) {
      const wing = box(0x405674, 0.21 * side, 0, 0, 0.49, 0.042, 0.137, group)
      wing.rotation.z = side * 0.34
    }
    scene.add(group)
    birds.push(group)
  }
  return {
    camera,
    toggleBlueprint() {
      blueprint = !blueprint
      return blueprint
    },
    get blueprint() {
      return blueprint
    },
    get stats() {
      const { triangles, lines } = renderer.info.render
      return { version: T.REVISION, triangles, lines }
    },
    resize(w, h) {
      renderer.setSize(w, h, false)
    },
    render(
      t,
      {
        bounds = null,
        preview = false,
        garden = false,
        sunset = false,
        liftY = landing,
        found = 0,
        dusk = 0,
      } = {},
    ) {
      if (elevator) elevator.position.y = liftY
      if (lights) lights(t, camera.position, found, dusk, preview)
      const portal = sunset && camera.getWorldDirection(forward).z > 0 ? 12 : garden ? 0 : null
      if (showOpenings) showOpenings(blueprint, garden, sunset)
      const near = preview ? (camera.position.z < 6 ? 0 : 12) : null
      if (near === 12) entrance.setComponents(0, 0, -1, 11.999)
      else entrance.setComponents(0, 0, 1, near === 0 ? -0.001 : 10000)
      // Build the static shadow map from every caster before view culling.
      if (filters && !renderer.shadowMap.needsUpdate)
        cull(camera, portal, blueprint ? lineFilters : filters, bounds, near === null ? null : entrance)
      if (blueprint) {
        renderer.render(plan, camera)
        return
      }
      sky.position.copy(camera.position)
      for (let i = 0; i < 72; i++) {
        const a = 1.91 * i + Math.sin(i + t * 0.55) * 0.13
        dust[i * 3] = Math.cos(a) * (1.86 + 0.46 * Math.cos(i))
        dust[i * 3 + 1] = (i * 0.73 + t * 0.32) % 5.4
        dust[i * 3 + 2] = 1.15 + Math.sin(a) * 0.46
      }
      motes.attributes.position.needsUpdate = true
      birds.forEach((bird, i) => {
        const a = i * 0.085 + t * 0.048
        bird.position.set(
          24 * Math.cos(a),
          6 + Math.sin(t * 0.64 + i) * 0.56 + 1.3 * Math.sin(i * 9),
          -29 + 9 * Math.sin(a),
        )
        bird.children.forEach((wing, j) => {
          wing.rotation.z = (j ? 1 : -1) * (0.22 + Math.cos(i + 3.9 * t) * 0.39)
        })
      })
      renderer.render(scene, camera)
    },
  }
}
