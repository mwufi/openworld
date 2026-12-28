import * as T from 'three'
import { archCutout } from '../../../sdk/arch.js'
import { plotGroup } from '../../../sdk/three.js'
import { along, isMarket } from '../draw.js'
import { plan } from '../plan.js'
import { blocks } from './blocks.js'
import { models } from './models.js'
import { random, signTexture, surround } from './art.js'

export function square(district, art) {
  const { kit, route } = district
  const scene = new T.Scene()
  const builder = models(scene)
  const board = plan(kit)
  const market = isMarket(kit)
  const moon = new T.DirectionalLight(0xffcecd, 2.3)
  moon.position.set(-5, 12, 6)
  scene.add(new T.HemisphereLight(0xf3deff, 0xb080df, 1.8), moon)
  const roll = random(523)
  if (market) stalls(scene, builder, district, roll)
  else blocks(scene, builder, district, board, art)
  const openings = board.live ? gates(scene, builder, board, market) : []
  if (market) festoons(builder, roll, art)
  builder.finish()
  const { gems, animate } = festival(scene, builder.glow, kit, route, roll, market)
  return { scene, gems, openings, animate }
}

function stalls(scene, builder, { kit, layout, route }, roll) {
  const { box, add, factories, staticWorld: base, colors } = builder
  const { ink, plum, wood, cream, pink } = colors
  surround(scene)
  const group = plotGroup(T.Group, kit, layout, factories)
  base.add(group)
  const floor = 0x3b325e
  box(base, 6, -0.19, 5, 15, 0.16, 15, floor)
  const path = new Set(route.map(([x, z]) => x + z * kit.columns))
  for (let x = 0; x < 7; x++)
    for (let z = 0; z < 6; z++) {
      const onRoute = path.has(x + z * kit.columns)
      const shade = onRoute ? 0x665582 : (x + z) % 2 ? 0x484071 : 0x403768
      box(base, 2 * x, -0.065, 2 * z, 1.98, 0.13, 1.98, shade)
      for (let i = 0; i < 4; i++) {
        box(
          base,
          2 * x + (i < 2 ? -1 : 1) * 0.82,
          0.002,
          2 * z + (i % 2 ? -1 : 1) * 0.82,
          0.042,
          0.008,
          0.042,
          onRoute ? 0xead6ac : 0x796795,
        )
      }
    }
  // Light the same cardinal path used by the editor and server.
  for (let i = 1; i < route.length; i++) {
    const [x, z] = route[i],
      [a, b] = route[i - 1]
    const angle = Math.atan2(z - b, x - a)
    for (const d of [-1, 1]) {
      const strip = box(
        base,
        x + a - d * Math.sin(angle) * 0.79,
        0.004,
        z + b + d * Math.cos(angle) * 0.79,
        1.92,
        0.014,
        0.045,
        0x7dfbef,
        1,
      )
      strip.rotation.y = -angle
    }
    for (let j = 0; j < 3; j++) {
      const step = box(
        base,
        x + a + (x - a) * j * 0.23,
        0.016,
        z + b + (z - b) * j * 0.23,
        0.087,
        0.02,
        0.087,
        cream,
        1,
      )
      step.rotation.y = Math.PI / 4
    }
  }
  for (const z of [-1.5, 11.5]) box(base, 6, -0.065, z, 14, 0.13, 1, 0x554373)
  for (const side of [-1, 1]) {
    const x = 6 + 7 * side
    for (let i = 0; i <= 7; i++) {
      box(base, x, 0.5, 2 * i - 2, 0.18, 1, 0.18, ink)
      box(base, x, 1.04, 2 * i - 2, 0.21, 0.14, 0.21, cream, 1)
    }
    box(base, x, 0.86, 5, 0.11, 0.12, 14, wood)
    box(base, x, 0.49, 5, 0.05, 0.07, 14, ink)
    for (let i = 0; i < 7; i++) {
      const xx = 6 + side * (9 + roll() * 7),
        y = roll() * 7 - 1.3,
        z = i * 4 - 7
      const w = 2 + roll() * 2
      box(base, xx, y * 0.5 - 5, z, w, y + 10, 3, 0x362758)
      box(base, xx, y, z, w + 0.18, 0.15, 3.2, plum)
      for (let j = 0; j < 5; j++) {
        box(
          base,
          xx - (side * w) / 2,
          y - 0.5 - j * 0.62,
          z,
          0.036,
          0.11,
          2.34,
          roll() > 0.5 ? pink : 0x988eff,
          1,
        )
      }
      box(base, xx, y + 0.5, z, 0.052, 1, 0.052, ink)
      add(base, 'gem', xx, y + 1, z, 0.14, 0.28, 0.14, pink, 1)
    }
  }
}

function gates(scene, builder, board, market) {
  const { box, add, glow, label, staticWorld: base, colors } = builder
  const { ink, plum, cream } = colors
  const openings = []
  for (const rear of [false, true]) {
    const arch = new T.Group()
    const gate = rear ? board.rear : board.front
    arch.position.set(gate.x, 0, gate.z)
    if (rear) arch.rotation.y = Math.PI
    base.add(arch)
    const tint = rear ? 0x8eafff : 0xff62bb
    const core = rear ? 0xdde6ff : 0xfff1be
    for (const side of [-1, 1]) {
      if (market) {
        for (let i = 0; i < 4; i++) {
          const x = side * (2 + i * 1.43)
          box(arch, x, 0.6, 0, 0.22, 1.2, 0.22, plum)
          box(arch, x, 1.14, 0, 0.32, 0.2, 0.32, tint, 1)
        }
        box(arch, side * 4.55, 0.9, 0, 4.85, 0.16, 0.15, ink)
        box(arch, side * 4.55, 0.55, 0, 4.85, 0.12, 0.12, tint, 1)
      }
      box(arch, 2.02 * side, 1.55, 0, 0.43, 3.1, 0.41, ink)
      box(arch, 1.865 * side, 1.55, 0.206, 0.12, 3.1, 0.079, core, 1)
      box(arch, 2.14 * side, 1.55, 0.21, 0.12, 3.1, 0.079, tint, 1)
      box(arch, 2.02 * side, 0.37, 0.05, 0.54, 0.74, 0.58, plum)
      box(arch, 2.02 * side, 0.73, 0.05, 0.58, 0.12, 0.62, core, 1)
      glow(arch, side * 1.94, 3.1, 0.28, 1.4, tint, 0.44)
    }
    for (const [r, width, color, z] of [
      [2.02, 0.231, ink, 0],
      [1.865, 0.06, core, 0.212],
      [2.14, 0.067, tint, 0.212],
    ]) {
      const ring = new T.Mesh(
        new T.TorusGeometry(r, width, 8, 56, Math.PI),
        new T.MeshBasicMaterial({ color }),
      )
      ring.position.set(0, 3.1, z)
      arch.add(ring)
    }
    for (let i = 0; i < 7; i++) {
      const a = ((i + 1) * Math.PI) / 8
      add(arch, 'gem', 2.39 * Math.cos(a), 3.1 + 2.39 * Math.sin(a), 0.01, 0.125, 0.22, 0.125, core, 1)
    }
    const cut = archCutout()
    cut.position.copy(arch.position)
    scene.add(cut)
    const geometry = cut.geometry.clone()
    const veil = new T.Mesh(geometry, new T.MeshBasicMaterial({ color: 0x574489, side: T.DoubleSide }))
    veil.position.copy(cut.position)
    scene.add(veil)
    openings.push({ cut, veil })
    if (rear) label(arch, 0, 5.95, 0.05, 3.36, 0.89, signTexture('STATION', '#acddff'), 0)
    else {
      add(arch, 'gem', 0, 5.98, 0, 0.68, 1.05, 0.42, 0xffbd72, 1)
      add(arch, 'gem', 0, 5.98, 0.18, 0.35, 0.6, 0.21, cream, 1)
      glow(arch, 0, 5.98, 0.28, 1.8, 0xffbd72)
    }
  }
  return openings
}

function festoons({ box, paper, sign, staticWorld: base, colors: { ink } }, roll, art) {
  // Festoon cables run above the stalls. No layout can place one in the lane.
  for (const z of [0.45, 7.6]) {
    const y = (x) => 4.3 + 0.044 * (x - 6) ** 2
    for (const x of [-1, 13]) box(base, x, y(x) / 2, z, 0.132, y(x), 0.132, ink)
    for (let i = 0; i < 28; i++) {
      const x = i * 0.5 - 1
      const wire = box(base, x + 0.25, (y(x) + y(x + 0.5)) * 0.5, z, 0.56, 0.033, 0.033, ink)
      wire.rotation.z = Math.atan2(y(x + 0.5) - y(x), 0.5)
    }
    for (let i = 0; i < 14; i++) {
      const x = -0.5 + i
      const length = 0.18 + roll() * 0.3
      box(base, x, y(x) - length / 2, z, 0.02, length, 0.02, ink)
      paper(base, x, y(x) - length - 0.2, z, [0xff7179, 0xffce6f, 0xff839f][i % 3], 0.84 + roll() * 0.34)
    }
  }
  sign(art)
}

function festival(scene, glow, kit, route, roll, market) {
  const gems = []
  const headings = []
  const size = market ? 1 : Math.min(1, (route.length - 1) / 3)
  const geo = new T.OctahedronGeometry(0.205)
  for (let i = 1; i <= 3; i++) {
    // Keep the first gem outside the pickup radius on two-tile boards.
    const progress = route.length === 2 ? 0.31 + (i - 1) / 4 : i / 4
    const step = progress * (route.length - 1)
    const [x, z] = market ? route[Math.round(step)] : along(route, progress)
    const next = Math.ceil(step)
    const horizontal = !market && route[next][0] !== route[next - 1][0]
    headings.push(horizontal ? Math.PI / 2 : 0)
    const offset = i % 2 ? 0.32 : -0.32
    const token = new T.Group()
    token.scale.setScalar(size)
    token.position.set(x * 2 + (horizontal ? 0 : offset), 1, z * 2 + (horizontal ? offset : 0))
    const mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0xffec80 }))
    mesh.scale.y = 1.5
    token.add(mesh)
    const hoop = new T.Mesh(
      new T.TorusGeometry(0.315, 0.024, 6, 20),
      new T.MeshBasicMaterial({ color: 0xffb659 }),
    )
    token.add(hoop)
    glow(token, 0, 0, 0.1, 1.3, 0xffba33, 0.72)
    gems.push(token)
    scene.add(token)
  }
  const width = kit.columns * 2 + 1
  const depth = kit.rows * 2 + 2
  const total = market ? 260 : T.MathUtils.clamp(width * depth, 60, 2048)
  const petals = new T.BufferGeometry(),
    points = new Float32Array(total * 3)
  const coords = points.map(() => roll())
  const vertices = new T.BufferAttribute(points, 3)
  petals.setAttribute('position', vertices)
  const wind = new T.Points(petals, new T.PointsMaterial({ color: 0xffbbdb, size: 0.045 }))
  wind.frustumCulled = false
  scene.add(wind)
  function animate(t, festival) {
    const count = festival ? total : Math.round(total / 4.5)
    for (let i = 0; i < count; i++) {
      const x = i * 3
      points[x] = coords[x] * width - 1.5 + 0.7 * Math.sin(t * 0.67 + i)
      points[x + 1] = (coords[x + 1] * 8 + 8 - ((t * 0.79) % 8)) % 8
      points[x + 2] = coords[x + 2] * depth - 2 + 0.4 * Math.cos(t + i)
    }
    vertices.needsUpdate = true
    petals.setDrawRange(0, count)
    wind.material.size = festival ? 0.091 : 0.045
    gems.forEach((m, i) => {
      m.position.y = 1.12 + (1 - size) * 0.5 + 0.085 * Math.sin(t * 2 + i)
      m.rotation.y = headings[i] + Math.sin(t * 1.8 + i) * 0.85
    })
  }
  return { gems, animate }
}
