// A painted fairground gallery in Canvas 2D. Everything is a flat polygon,
// drawn from far to near, so no depth buffer is needed.
import { back, counter, crest, magazine, place, rows } from './rules.js'

const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d')
const cream = '#f6ead0',
  tomato = '#d3452a',
  mustard = '#e9a93a',
  ink = '#17322f'
const paint = ['#1f5a58', '#3a8580', '#69aba2'] // Waves, nearest first
let w, h, f, view // Screen size, focal length and world-to-camera transform

function begin(p) {
  const ratio = Math.min(2, devicePixelRatio || 1)
  w = innerWidth
  h = innerHeight
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
  }
  ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
  f = h / (2 * Math.tan((p.fov * Math.PI) / 360))
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw),
    a = Math.sin(p.pitch),
    b = Math.cos(p.pitch)
  view = ([x, y, z]) => {
    const dx = x - p.x,
      dy = y - p.y,
      dz = z - p.z,
      d = -s * dx - c * dz
    return [c * dx - s * dz, b * dy - a * d, b * d + a * dy]
  }
  const sky = ctx.createLinearGradient(0, h / 2 + Math.tan(p.pitch) * f - h, 0, h / 2 + Math.tan(p.pitch) * f)
  sky.addColorStop(0, '#6fb0b0')
  sky.addColorStop(1, '#f3dfb4')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)
}
const near = 0.05
const flat = ([x, y, d]) => [w / 2 + (f * x) / d, h / 2 - (f * y) / d]

// Fill a polygon of camera-space points, clipped just in front of the eye.
function fill(color, points) {
  ctx.fillStyle = color
  ctx.beginPath()
  points.forEach((q, i) => {
    const o = points.at(i - 1)
    if (o[2] > near !== q[2] > near) {
      const t = (near - o[2]) / (q[2] - o[2])
      ctx.lineTo(...flat([o[0] + (q[0] - o[0]) * t, o[1] + (q[1] - o[1]) * t, near]))
    }
    if (q[2] > near) ctx.lineTo(...flat(q))
  })
  ctx.fill()
}
const poly = (color, ...points) => fill(color, points.map(view))
const panel = (color, x, y, x2, y2, z) => poly(color, [x, y, z], [x2, y, z], [x2, y2, z], [x, y2, z])
const disc = (color, x, y, z, r, squash = 1) =>
  poly(
    color,
    ...Array.from({ length: 28 }, (_, i) => {
      const a = (i * Math.PI) / 14
      return [x + Math.cos(a) * r, y + Math.sin(a) * r * squash, z]
    }),
  )

// Lettering painted on a wall. `right` is the reader's right along X.
function sign(text, color, x, y, z, size, right) {
  const at = [
    [x, y, z],
    [x + right, y, z],
    [x, y - 1, z],
  ].map(view)
  if (at.some((q) => q[2] < near)) return
  const [o, u, v] = at.map(flat)
  ctx.save()
  ctx.transform(...[u[0] - o[0], u[1] - o[1], v[0] - o[0], v[1] - o[1]].map((n) => n / 100), ...o)
  label(text, color, 0, 0, size * 100)
  ctx.restore()
}
function label(text, color, x, y, size, align = 'center') {
  ctx.font = '700 ' + size + 'px Georgia, serif'
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}

function gate(p) {
  if (p.z <= 0) return
  panel('#c98f52', -7, 0, 7, 5.6, 0)
  for (let x = -7; x < 7; x += 2) panel('#bd8347', x, 0, x + 1, 5.6, 0)
  const arch = (r, foot) => [
    [r, 0, 0],
    ...Array.from({ length: 21 }, (_, i) => [
      Math.cos((i * Math.PI) / 20) * r,
      foot + Math.sin((i * Math.PI) / 20) * r,
      0,
    ]),
    [-r, 0, 0],
  ]
  poly(cream, ...arch(2.05, 3.1))
  poly(ink, ...arch(1.8, 3.1))
  sign('RALLY', cream, 0, 2.2, 0, 0.6, 1)
}

export function draw(p, { targets, time, marks }) {
  begin(p)
  poly('#d8ae6c', [-7, 0, -4], [7, 0, -4], [7, 0, back], [-7, 0, back])
  // The backdrop is a painted sunrise.
  panel('#f3d9a0', -7, 0, 7, 5.2, back)
  for (let i = 0; i < 9; i++) {
    const ray = (n) => [7 * Math.cos((n * Math.PI) / 18), 1.8 + 3.4 * Math.sin((n * Math.PI) / 18), back]
    poly('#edbf6b', [0, 1.8, back], ray(i * 2 + 0.5), ray(i * 2 + 1.5))
  }
  disc(tomato, 0, 1.8, back, 1.9)
  panel(ink, -4, 5.2, 4, 6.6, back)
  sign('CORK RANGE', cream, 0, 5.87, back, 0.95, -1)
  for (const x of [-7, 7])
    for (let z = 0; z < back; z += 2)
      poly(z % 4 ? cream : mustard, [x, 0, z], [x, 3, z], [x, 3, z + 2], [x, 0, z + 2])
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i]
    for (const target of targets) {
      const { x, y, z, up } = place(target, time)
      const fall = Math.max(0, 1 - (time - target.hit) / 0.18)
      if (target.row !== i || up + fall === 0) continue
      const top = fall ? row.height + 0.62 : y
      const r = target.radius,
        squash = fall || 1
      panel('#8a5a2e', x - 0.05, 0, x + 0.05, top, z)
      disc(fall ? mustard : tomato, x, top, z, r, squash)
      disc(cream, x, top, z, r * 0.7, squash)
      disc(target.points === 50 ? mustard : tomato, x, top, z, r * 0.35, squash)
    }
    const edge = Array.from({ length: 113 }, (_, n) => [n / 8 - 7, crest(row, n / 8 - 7), row.z])
    poly(cream, [-7, 0, row.z], ...edge, [7, 0, row.z])
    poly(paint[i], [-7, 0, row.z], ...edge.map(([x, y, z]) => [x, y - 0.07, z]), [7, 0, row.z])
  }
  const { z, height } = counter
  poly('#b8763a', [-7, height, z], [7, height, z], [7, height, z + 0.7], [-7, height, z + 0.7])
  for (let x = -7; x < 7; x++) panel(x % 2 ? tomato : cream, x, 0, x + 1, height - 0.08, z)
  panel(ink, -7, height - 0.1, 7, height, z)
  for (let x = -7; x < 7; x++) {
    panel(x % 2 ? tomato : cream, x, 4, x + 1, 4.9, z)
    disc(x % 2 ? tomato : cream, x + 0.5, 4, z, 0.5, 0.5)
  }
  for (const { point, text, age } of marks) {
    const { x, y, z } = point
    if (text) sign(text, ink, x, y + 0.55 + age * 0.7, z - 0.1, 0.5, -1)
    else disc(cream, x, y, z - 0.02, 0.05 + age * 0.12)
  }
  gate(p)
}

// Only an active game draws this. `cursor` is set while pointing at targets.
export function hud({ score, gun, spread, kick, steady, cursor, auto }) {
  const x = w / 2,
    y = h / 2
  if (cursor) {
    ctx.strokeStyle = ink
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(cursor.x * w, cursor.y * h, 15 + kick * 8, 0, Math.PI * 2)
    ctx.stroke()
  } else {
    // The popgun, in camera space. It rises to the middle while aiming.
    const dx = 0.3 * (1 - steady)
    const dy = -0.3 + 0.07 * steady - (gun.reload > 0 ? 0.14 : 0) + kick * 0.02
    const part = (color, ...points) =>
      fill(
        color,
        points.map(([a, b, d]) => [a + dx * (1.25 - d / 4), b + dy, d - kick * 0.07]),
      )
    part(ink, [-0.025, 0.02, 0.9], [-0.02, 0.05, 1.7], [-0.02, 0, 1.7], [-0.025, -0.05, 0.9])
    part('#3f6f6a', [-0.025, 0.02, 0.9], [-0.02, 0.05, 1.7], [0.02, 0.05, 1.7], [0.025, 0.02, 0.9])
    part(tomato, [-0.024, 0.055, 1.6], [0.024, 0.055, 1.6], [0.024, 0.055, 1.7], [-0.024, 0.055, 1.7])
    part('#6e4321', [-0.06, -0.02, 0.2], [-0.03, 0.02, 1], [-0.03, -0.1, 1], [-0.06, -0.3, 0.2])
    part('#9a6233', [-0.06, -0.02, 0.2], [-0.03, 0.02, 1], [0.03, 0.02, 1], [0.06, -0.02, 0.2])
    const gap = 3 + Math.tan(spread) * f
    const arms = new Path2D()
    for (const side of [-1, 1]) {
      arms.rect(x + side * (gap + 5) - 5, y - 1, 10, 2)
      arms.rect(x - 1, y + side * (gap + 5) - 5, 2, 10)
    }
    ctx.strokeStyle = ink
    ctx.lineWidth = 3
    ctx.stroke(arms)
    ctx.fillStyle = cream
    ctx.fill(arms)
  }
  // A paper ticket with the score and the corks left.
  const top = w > 600 ? 92 : 74
  ctx.fillStyle = ink
  ctx.fillRect(x - 118, top + 4, 236, 44)
  ctx.fillStyle = cream
  ctx.fillRect(x - 118, top, 236, 44)
  label(score, ink, x - 104, top + 23, 25, 'left')
  if (gun.reload > 0) label('Reloading', ink, x + 104, top + 23, 16, 'right')
  else if (gun.ammo === 0 && !auto) label('Reload (R)', tomato, x + 104, top + 23, 16, 'right')
  else
    for (let i = 0; i < magazine; i++) {
      ctx.fillStyle = i < gun.ammo ? '#b8763a' : '#e3d3b0'
      ctx.fillRect(x - 4 + i * 9, top + 13, 6, 18)
    }
}
