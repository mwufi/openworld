import * as T from 'three'
import { checkPlot } from '../../../sdk/plot.js'
import { canvasMap, random, signTexture, surround } from './art.js'
import { colliders } from './walk.js'

// Same order as the workshop's footprint colors, independent of piece names.
const palette = [
  ['#ffb761', '#ff666f', '#913259'],
  ['#5df5e4', '#399bd6', '#4741a0'],
  ['#ff9fdd', '#e059bc', '#673582'],
]
const ink = 0x221c42

// Keep one draw call per surface, even for thousands of tiles. Only the
// instance transforms and tints vary. Nothing in the kit names a model.
function batches(scene) {
  const groups = []
  function surface(geometry, material) {
    const rows = []
    groups.push({ geometry, material, rows })
    return (...args) => rows.push(args)
  }
  function finish() {
    const matrix = new T.Matrix4()
    const scale = new T.Vector3()
    const tint = new T.Color()
    for (const { geometry, material, rows } of groups) {
      if (!rows.length) continue
      const mesh = new T.InstancedMesh(geometry, material, rows.length)
      rows.forEach(([x, y, z, w, h, d, color, yaw = 0], i) => {
        matrix
          .makeRotationY(yaw)
          .scale(scale.set(w, h, d))
          .setPosition(x, y, z)
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, tint.set(color))
      })
      scene.add(mesh)
    }
  }
  const cube = new T.BoxGeometry()
  const box = surface(cube, new T.MeshLambertMaterial())
  const light = surface(cube, new T.MeshBasicMaterial())
  const painted = (geometry, map) => surface(geometry, new T.MeshBasicMaterial({ map }))
  return { box, light, painted, finish }
}

// Paint the glass, framing and vents once per color. A panel spans one cell
// so a long wall gets more windows instead of stretching a single window.
function facade([neon, color, shade], front = false) {
  return canvasMap(256, 256, (c) => {
    const glass = c.createLinearGradient(0, 30, 0, 200)
    glass.addColorStop(0, shade)
    glass.addColorStop(0.12, '#211d42')
    glass.addColorStop(0.86, '#403860')
    glass.addColorStop(1, color)
    c.fillStyle = '#211b42'
    c.fillRect(0, 0, 256, 256)
    c.fillStyle = glass
    c.fillRect(8, 24, 240, 160)
    c.fillStyle = '#ffffff13'
    for (const x of [8, 42, 143]) {
      c.beginPath()
      c.moveTo(x + 75, 24)
      c.lineTo(x + 101, 24)
      c.lineTo(x + 26, 184)
      c.lineTo(x, 184)
      c.fill()
    }
    c.fillStyle = '#161637'
    for (const x of [60, 125, 190]) c.fillRect(x, 24, 6, 160)
    c.fillRect(8, 59, 240, 6)
    c.fillStyle = shade
    for (let i = 0; i < 5; i++) c.fillRect(12, 205 + 8 * i, 154, 4)
    c.fillStyle = neon
    for (let i = 0; i < 4; i++) c.fillRect(186 + i * 15, 210, 8, 24)
    c.shadowColor = color
    c.shadowBlur = 14
    c.fillRect(8, 184, 240, 5)
    c.fillRect(8, 9, 240, 5)
    for (const x of [15, 139, 202]) c.fillRect(x, 38, 37, 5)
    if (!front) return
    c.fillStyle = '#151336'
    c.fillRect(65, 58, 126, 126)
    c.fillStyle = neon
    c.fillRect(65, 58, 126, 5)
    c.translate(128, 121)
    c.rotate(Math.PI / 4)
    c.strokeStyle = neon
    c.lineWidth = 5
    c.strokeRect(-27, -27, 54, 54)
    c.fillRect(-12, -12, 24, 24)
  })
}

function buildings({ box, light, painted }, kit, placements, solid) {
  const panel = new T.PlaneGeometry()
  const windows = palette.map((colors) => painted(panel, facade(colors)))
  const signs = palette.map((colors) => painted(panel, facade(colors, true)))
  const pieces = new Map(kit.pieces.map((shape, i) => [shape.id, { ...shape, index: i % 3 }]))
  for (const { x, z, turn, piece } of placements) {
    const { width, depth, index } = pieces.get(piece)
    const [neon, color, shade] = palette[index]
    const yaw = (-turn * Math.PI) / 2
    const w = 2 * width - 0.16
    const d = 2 * depth - 0.16
    const h = 2.2 + index * 0.12
    box(x, h / 2, z, w, h, d, color, yaw)
    // Solid neighbors hide the trim on enclosed single-cell blocks.
    if (
      width === 1 &&
      depth === 1 &&
      solid(x - 2, z) &&
      solid(x + 2, z) &&
      solid(x, z - 2) &&
      solid(x, z + 2)
    )
      continue
    light(x, 0.19, z, w + 0.05, 0.07, d + 0.05, neon, yaw)
    light(x, h, z, w + 0.08, 0.1, d + 0.08, neon, yaw)
    box(x, h + 0.15, z, w - 0.16, 0.24, d - 0.16, ink, yaw)
    for (let side = 0; side < 4; side++) {
      const angle = yaw + (side * Math.PI) / 2
      const count = side % 2 ? depth : width
      const radius = (side % 2 ? w : d) / 2 + 0.01
      const c = Math.cos(angle)
      const s = Math.sin(angle)
      for (let j = 0; j < count; j++) {
        const offset = j * 2 - count + 1
        const px = x + radius * s + offset * c
        const pz = z + radius * c - offset * s
        if (solid(px + s, pz + c)) continue
        const paint = side === 2 && j === Math.floor(count / 2) ? signs[index] : windows[index]
        paint(px, h / 2 + 0.11, pz, 1.68, h - 0.52, 1, 0xffffff, angle)
      }
      // A canopy projects above the model's north face and follows each quarter turn.
      if (side === 2) light(x + s * radius, h - 0.16, z + c * radius, w * 0.72, 0.07, 0.12, neon, angle)
    }
    if (width * depth < 3) continue
    const floors = Math.min(4, width + depth - 2)
    box(x, h + 0.26 + floors * 0.46, z, w - 0.52, floors * 0.92, d - 0.52, shade, yaw)
    for (let i = 0; i < floors; i++) {
      const y = h + 0.73 + 0.92 * i
      light(x, y, z, w - 0.47, 0.22, d - 0.47, neon, yaw)
      box(x, y + 0.2, z, w - 0.44, 0.15, d - 0.44, ink, yaw)
    }
    const roof = h + 0.26 + floors * 0.92
    box(x, roof + 0.1, z, w - 0.41, 0.2, d - 0.41, ink, yaw)
    box(x, roof + 0.8, z, 0.06, 1.3, 0.06, ink)
    light(x, roof + 1.45, z, 0.14, 0.18, 0.14, neon)
  }
}

function tile(route) {
  return canvasMap(256, 256, (c) => {
    c.fillStyle = route ? '#415d70' : '#d5cfff'
    c.fillRect(0, 0, 256, 256)
    c.fillStyle = route ? '#476878' : '#ffffff'
    c.fillRect(4, 4, 248, 248)
    c.lineWidth = 2
    c.strokeStyle = route ? '#84c0b6' : '#d8d3ff'
    c.strokeRect(12, 12, 232, 232)
    c.fillStyle = route ? '#bcffda' : '#cbc3f4'
    for (const x of [18, 230]) for (const y of [18, 230]) c.fillRect(x, y, 8, 8)
    if (!route) return
    c.shadowBlur = 18
    c.shadowColor = '#6affbb'
    c.fillStyle = '#abffdd'
    for (const x of [10, 240]) c.fillRect(x, 43, 6, 170)
    c.strokeStyle = '#e8ffcb'
    c.lineWidth = 9
    for (const y of [92, 134]) {
      c.beginPath()
      c.moveTo(88, y + 28)
      c.lineTo(128, y)
      c.lineTo(168, y + 28)
      c.stroke()
    }
  })
}

function deck(scene, { box, light, painted }, { kit, route }, { live, front, rear }) {
  const { columns, rows } = kit
  const cx = columns - 1
  const cz = rows - 1
  const end = live ? rows + 1 : rows
  box(cx, -0.29, cz, columns * 2, 0.54, end * 2, ink)
  const plane = new T.PlaneGeometry().rotateX(-Math.PI / 2)
  const plate = painted(plane, tile(false))
  const lane = painted(plane, tile(true))
  const path = new Set(route.map(([x, z]) => x + z * columns))
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < columns; x++) {
      if (!path.has(x + z * columns)) plate(x * 2, 0, z * 2, 1.97, 1, 1.97, (x + z) % 2 ? 0x605c9c : 0x56518d)
    }
  }
  for (const [i, [x, z]] of route.entries()) {
    const [a, b] = route[i + 1] ?? [x, z - 1]
    if (i < route.length - 1 || live) lane(x * 2, 0, z * 2, 1.97, 1, 1.97, 0xffffff, Math.atan2(x - a, z - b))
    else plate(x * 2, 0, z * 2, 1.97, 1, 1.97, 0x599f93)
  }
  function rail(x, z, length, yaw) {
    if (length <= 0) return
    box(x, 0.83, z, length, 0.12, 0.13, ink, yaw)
    light(x, 0.75, z, length, 0.045, 0.08, 0x87ceff, yaw)
    box(x, 0.32, z, length, 0.08, 0.07, ink, yaw)
    const posts = Math.ceil(length / 3)
    for (let i = 0; i <= posts; i++) {
      const offset = (i / posts - 0.5) * length
      const px = x + Math.cos(yaw) * offset
      const pz = z - Math.sin(yaw) * offset
      box(px, 0.48, pz, 0.14, 0.96, 0.14, ink)
      light(px, 0.97, pz, 0.14, 0.08, 0.14, 0xffb4e8)
    }
  }
  for (const side of [-1, 1]) {
    rail(cx + side * columns, cz, end * 2, Math.PI / 2)
    if (!live) rail(cx, cz + side * end, columns * 2, 0)
    else {
      const { x, z } = side < 0 ? front : rear
      // Give edge doors a landing even on single-column plots.
      box(cx, -0.07, z - side * 0.5, columns * 2, 0.12, 1, 0x554373)
      box(x, -0.12, z, 4.7, 0.24, 1.7, 0x484071)
      rail((x - 3) / 2, z, x - 1, 0)
      rail((x + 2 * columns + 1) / 2, z, 2 * columns - x - 3, 0)
    }
  }
  if (live) return
  for (const [name, cell, tint] of [
    ['ENTRY', kit.entry, '#acddff'],
    ['EXIT', kit.exit, '#c3ff9d'],
  ]) {
    const [x, z] = cell.map((v) => v * 2)
    const badge = new T.Sprite(new T.SpriteMaterial({ map: signTexture(name, tint) }))
    badge.scale.set(1.66, 0.44, 1)
    badge.position.set(x, 2.36, z)
    scene.add(badge)
    for (const side of [-1, 1]) {
      light(x + side * 0.91, 0.02, z, 0.05, 0.04, 1.86, tint)
      light(x, 0.02, z + side * 0.91, 1.86, 0.04, 0.05, tint)
    }
  }
}

function skyline(scene, { box, light, painted }, { columns, rows }) {
  const sky = new T.Group()
  surround(sky)
  // The market panorama has four 88-unit panels centered around (6, 5).
  // Fill the open sky above them and keep every edge beyond the board.
  const scale = 1 + Math.max(columns, rows) / 44
  const star = random(221)
  const points = new Float32Array(2000 * 3)
  for (let i = 0; i < points.length; i += 3) {
    points[i] = 6 + (star() - 0.5) * 88
    points[i + 1] = 30
    points[i + 2] = 5 + (star() - 0.5) * 88
  }
  const stars = new T.BufferGeometry()
  stars.setAttribute('position', new T.BufferAttribute(points, 3))
  sky.add(new T.Points(stars, new T.PointsMaterial({ color: 0xb2a7e2, size: 0.1 * scale, fog: false })))
  sky.scale.setScalar(scale)
  sky.position.set(columns - 1 - 6 * scale, 0, rows - 1 - 5 * scale)
  scene.add(sky)
  scene.background = new T.Color(0x130e38)
  scene.fog = new T.FogExp2(0x946db3, 0.012)
  const roll = random(81)
  const glass = canvasMap(128, 512, (c, w, h) => {
    c.fillStyle = '#322958'
    c.fillRect(0, 0, w, h)
    for (let x = 6; x < w; x += 13) {
      for (let y = 11; y < h; y += 18) {
        c.fillStyle = roll() > 0.72 ? ['#ffc388', '#ff94be', '#6edbf8'][Math.floor(roll() * 3)] : '#241d4c'
        c.fillRect(x, y, 8, 9)
      }
    }
  })
  const tower = painted(new T.BoxGeometry(), glass)
  for (let side = 0; side < 4; side++) {
    const extent = (side % 2 ? rows : columns) + 10
    for (let i = -extent; i < extent; i += 5) {
      const distance = (side % 2 ? columns : rows) + 7 + 13 * roll()
      const x = columns - 1 + (side % 2 ? distance * (side - 2) : i)
      const z = rows - 1 + (side % 2 ? i : distance * (side - 1))
      const y = 14 * roll() ** 2 - 1
      const w = 3 + 2 * roll()
      const [neon] = palette[Math.floor(roll() * 3)]
      tower(x, y / 2 - 9, z, w, y + 18, w, 0xffffff)
      light(x, y, z, w + 0.06, 0.16, w + 0.06, neon)
      box(x, y + 0.4, z, w * 0.62, 0.77, w * 0.62, ink)
      box(x, y + 1.4, z, 0.08, 2, 0.08, ink)
      light(x, y + 2.4, z, 0.14, 0.2, 0.14, 0xff90bb)
    }
  }
}

export function blocks(scene, builder, district, board, art) {
  const { kit, layout } = district
  const checked = checkPlot({ ...kit, meters: 2 }, layout)
  if (!checked.ok) throw Error(checked.error.message)
  const batch = batches(scene)
  skyline(scene, batch, kit)
  deck(scene, batch, district, board)
  buildings(batch, kit, checked.placements, colliders(kit, layout).solid)
  if (art) {
    const { front, live } = board
    const x = live ? front.x + (front.x < kit.columns - 1 ? 2.9 : -2.9) : kit.columns - 1
    const z = live ? front.z : -1
    batch.box(x, 2.5, z, 0.13, 5, 0.13, ink)
    batch.light(x, 5.2, z, 1.74, 1.74, 0.12, 0xff9fdd)
    builder.label(builder.staticWorld, x, 5.2, z + 0.08, 1.57, 1.57, art, 0)
  }
  batch.finish()
}
