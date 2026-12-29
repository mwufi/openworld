// A software renderer built on the 2D canvas. World space uses metres so
// neighboring engines can project the pit lane through a real opening.
import { distance } from './track.js'
import { spring, width } from '../sdk/geometry.js'

export function road(canvas) {
  // Draw the repeated pixel art into small reusable layers. Keeping these
  // canvases CPU-backed avoids thousands of individual GPU path submissions.
  const surface2d = (alpha = false) =>
    document.createElement('canvas').getContext('2d', { alpha, willReadFrequently: true })
  const display = canvas.getContext('2d', { alpha: true, willReadFrequently: true })
  const sunset = surface2d(),
    track = surface2d(true),
    tree = surface2d(true),
    glints = surface2d(true)
  const overlay = glints.canvas
  overlay.hidden = true
  canvas.after(overlay)
  let ctx = display
  let skyKey = '',
    trackKey = '',
    stillAt = Infinity

  let w, h, unit
  function resize() {
    const ratio = Math.min(1, 420 / innerHeight, 900 / innerWidth)
    w = canvas.width = Math.round(innerWidth * ratio)
    h = canvas.height = Math.round(innerHeight * ratio)
    unit = h / 360
    for (const layer of [sunset, track]) {
      layer.canvas.width = w
      layer.canvas.height = h
      layer.imageSmoothingEnabled = false
    }
    display.imageSmoothingEnabled = false
    skyKey = trackKey = ''
    overlay.hidden = true
  }
  resize()
  addEventListener('resize', resize)
  const floor = Math.floor,
    min = Math.min,
    max = Math.max,
    PI = Math.PI
  let seed = 89617
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const stars = Array.from({ length: 170 }, () => [rand(), rand(), rand() * 13])
  const skyline = Array.from({ length: 100 }, () => [rand(), rand(), rand()])
  const pink = '#ff4e9f',
    mint = '#6effff',
    blue = '#3d4bff',
    night = '#231239'
  function rect(c, x, y, a, b) {
    ctx.fillStyle = c
    ctx.fillRect(Math.round(x), Math.round(y), Math.ceil(a), Math.ceil(b))
  }
  function poly(c, points) {
    if (points.length < 3) return
    ctx.beginPath()
    for (const [x, y] of points) ctx.lineTo(Math.round(x), Math.round(y))
    ctx.closePath()
    ctx.fillStyle = c
    ctx.fill()
  }
  function gradient(a, b, colors) {
    const g = ctx.createLinearGradient(0, a, 0, b)
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c))
    return g
  }
  function lines(c, width, points) {
    ctx.beginPath()
    for (const [x, y] of points) ctx.lineTo(floor(x), floor(y))
    ctx.strokeStyle = c
    ctx.lineWidth = Math.max(1, width)
    ctx.stroke()
  }
  let p, sy, cy, sp, cp, f
  const view = (x, y, z) => {
    const dx = x - p.x,
      dz = z - p.z,
      dy = y - p.y,
      along = sy * dx + cy * dz
    return [dx * cy - dz * sy, dy * cp + along * sp, dy * sp - along * cp]
  }
  const project = ([x, y, z]) => [w / 2 + (x * f) / z, h / 2 - (y * f) / z]
  function surface(c, ...points) {
    const vertices = points.map((pt) => view(...pt))
    const polygon = []
    let a = vertices.at(-1)
    for (const b of vertices) {
      if (a[2] < 0.03 !== b[2] < 0.03) {
        const t = (0.03 - a[2]) / (b[2] - a[2])
        polygon.push(project([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.03]))
      }
      if (b[2] >= 0.03) polygon.push(project(b))
      a = b
    }
    poly(c, polygon)
  }
  function strip(c, left, right, near, far, y = 0) {
    surface(c, [left, y, -near], [right, y, -near], [right, y, -far], [left, y, -far])
  }
  function sky(t) {
    const horizon = Math.round(h / 2 + f * Math.tan(p.pitch))
    const sunX = w / 2 + Math.tan(p.yaw) * f,
      sunY = horizon - 0.215 * f
    const radius = f * 0.222
    rect(
      gradient(horizon - 0.72 * f, horizon, ['#110f3f', '#472086', '#a1369e', '#fe5b87', '#ffbd74']),
      0,
      0,
      w,
      h,
    )
    for (const [u, v, twinkle] of stars) {
      const x = (((u * w + p.yaw * f) % w) + w) % w
      const y = horizon - (0.14 + v * 0.7) * f
      const glint = Math.sin(t * 1.4 + twinkle)
      rect('#ffeeec', x, y, glint > 0.9 ? 2 : 1, 1)
      if (glint > 0.98) {
        rect('#fff4eb', x - 1, y, 4, 1)
        rect('#fff4eb', x, y - 2, 1, 5)
      }
    }
    if (cy > 0 && sunX > -2 * radius && sunX < w + 2 * radius) {
      const glow = ctx.createRadialGradient(sunX, sunY, radius * 0.5, sunX, sunY, radius * 1.7)
      glow.addColorStop(0, '#ffbc558c')
      glow.addColorStop(1, '#ff9a4000')
      rect(glow, 0, 0, w, h)
      const sun = gradient(sunY - radius, sunY + radius, ['#fffdc2', '#ffe370', '#ff9f50', '#ff5177'])
      for (let y = -floor(radius); y <= radius; y++) {
        if (y > 0 && y % 9 < 1 + floor((5 * y) / radius)) continue
        const len = Math.sqrt(radius * radius - y * y)
        rect(sun, sunX - len, sunY + y, 2 * len, 1)
      }
    }
    // Distant mountain parallax and the lights across the bay.
    for (let i = 0; i < 3; i++) {
      const path = [[-1, horizon + 1]]
      for (let x = -1; x < w + 10; x += 5) {
        const u = (x - w / 2) / f - p.yaw
        const y =
          (0.064 + 0.04 * Math.sin(u * 11 + i * 3) + 0.013 * Math.cos(u * 53 - i)) *
          (0.28 + Math.min(1, Math.abs(u) * 2.1))
        path.push([x, horizon - y * f * (1.6 - 0.35 * i)])
      }
      path.push([w + 10, horizon + 1])
      poly(['#bc4089', '#81358b', '#472265'][i], path)
    }
    for (const [u, v, l] of skyline) {
      const x = (((u * w + p.yaw * f) % w) + w) % w
      const width = (0.014 + l * 0.042) * f
      const height = (0.032 + 0.11 * v) * f * min(1, (Math.abs(x - w / 2) / f) * 2.6 + 0.2)
      const y = horizon - height
      rect(v > 0.54 ? '#291c57' : '#432267', x, y, width, height + 2)
      rect(l > 0.45 ? pink : mint, x, y, 1, height)
      if (v > 0.78) {
        rect('#27205a', x + width * 0.22, y - 4, width * 0.6, 6)
        rect(pink, x + width * 0.5, y - 10, 1, 9)
      }
      for (let r = 3; r < height - 2; r += 4) {
        if (floor(r * v) % 3 !== 0) rect(l > 0.45 ? '#be51c4' : '#4868eb', x + 3, y + r, max(1, width - 5), 1)
      }
    }
    rect(
      gradient(horizon, horizon + f * 0.6, ['#ce4192', '#452484', '#0a1541']),
      0,
      horizon,
      w,
      max(h - horizon, 0),
    )
    for (const [u, v, l] of stars) {
      const y = horizon + v * v * 0.65 * f
      const x = (((u * w + p.yaw * f + Math.sin(t + l) * unit * 4) % w) + w) % w
      rect(l < 6 ? '#ff66bc' : '#7eadff', x, y, 3 + v * 16, 1)
    }
  }
  function course() {
    strip('#15133b', -5.6, 5.6, -20, distance + 120)
    // The lane stripes, curb lights and perspective grid are real ground quads.
    const start = Math.floor(-p.z / 5) * 5
    const direction = cy >= 0 ? 1 : -1
    for (let i = 39; i >= -6; i--) {
      const z = start + direction * i * 5
      if (z < 0 || z > distance + 60) continue
      strip('#583288', -5.4, 5.4, z, z + 0.045)
      for (const lane of [-1, 1]) {
        strip('#472c73', lane * 2.9 - 0.012, lane * 2.9 + 0.012, z, z + 5)
        strip('#a094fc', lane * 1.45 - 0.043, lane * 1.45 + 0.043, z, z + 2.7)
        strip(z % 10 ? pink : '#f3adff', lane * 5 - 0.27, lane * 5 + 0.27, z, z + 5)
        strip('#12a9d2', lane * 4.7 - 0.035, lane * 4.7 + 0.035, z, z + 5)
        strip('#994797', lane * 4.48 - 0.02, lane * 4.48 + 0.02, z, z + 5)
      }
    }
    for (const z of [4, distance]) {
      if (Math.abs(-p.z - z) > 120) continue
      for (let i = -9; i < 9; i++)
        for (let j = 0; j < 2; j++)
          strip((i + j) % 2 ? '#21204e' : '#fff3cb', i * 0.5, (i + 1) * 0.5, z + j * 0.5, z + (j + 1) * 0.5)
    }
  }
  function paintPalm(x, y, size, side) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale((side * size) / 85, size / 85)
    poly('#13122d', [
      [-4, 1],
      [3, 1],
      [10, -45],
      [7, -82],
      [4, -78],
      [3, -44],
    ])
    lines('#ff66b8', 1.4, [
      [3, 1],
      [10, -45],
      [7, -82],
    ])
    for (let i = 0; i < 9; i++) {
      const angle = i * 2.4
      const dx = Math.cos(angle) * 42,
        dy = Math.sin(angle) * 28
      for (let j = 0; j < 9; j++) {
        const k = j / 9,
          x0 = 6 + dx * k,
          y0 = -79 + dy * k - 18 * Math.sin(PI * k) + 16 * k
        const x1 = x0 + dx / 9,
          y1 = -79 + dy * (k + 0.12) - 18 * Math.sin(PI * (k + 0.12)) + 16 * (k + 0.12)
        poly(i % 2 ? night : '#191030', [
          [x0, y0],
          [x1, y1],
          [x1, y1 + 5],
          [x1 + dx * 0.03, y1 + 12 - 6 * k],
          [x0, y0 + 6],
        ])
      }
    }
    ctx.restore()
  }
  tree.canvas.width = 208
  tree.canvas.height = 256
  ctx = tree
  paintPalm(104, 249, 170, 1)
  ctx = display
  function palm(x, y, size, side) {
    ctx.save()
    ctx.translate(Math.round(x), Math.round(y))
    ctx.scale((side * size) / 170, size / 170)
    ctx.drawImage(tree.canvas, -104, -249)
    ctx.restore()
  }
  function sign(x, y, r, dir) {
    poly('#211335', [
      [x - r, y],
      [x + r, y],
      [x + 0.75 * r, y - 2 * r],
      [x - 0.75 * r, y - 2 * r],
    ])
    lines(pink, r * 0.12, [
      [x - r, y],
      [x - 0.75 * r, y - 2 * r],
      [x + 0.75 * r, y - 2 * r],
      [x + r, y],
    ])
    lines('#ffeaa4', r * 0.22, [
      [x - dir * r * 0.2, y - 0.55 * r],
      [x + dir * r * 0.35, y - r],
      [x - dir * r * 0.2, y - 1.45 * r],
    ])
  }
  function object(x, z, draw) {
    const q = view(x, 0, -z)
    if (q[2] < 0.4 || q[2] > 180) return
    const [u, v] = project(q),
      ratio = f / q[2]
    if (u < -ratio * 5 || u > w + ratio * 5) return
    draw(u, v, ratio)
  }
  function scenery(t) {
    const direction = cy >= 0 ? 1 : -1
    const center = Math.round(-p.z / 10) * 10
    for (let i = 16; i >= -2; i--) {
      const z = center + i * 10 * direction
      if (z < 3 || z > distance + 60) continue
      for (const side of [-1, 1]) {
        object(6.6 * side, z, (x, y, r) => palm(x, y, r * (4.9 + 0.8 * Math.cos(z * 0.1 * side)), side))
        object(5.45 * side, z + 4, (x, y, r) => {
          rect('#2c1b59', x - r * 0.08, y - r * 2, r * 0.16, r * 2)
          rect(mint, x - r * 0.055, y - r * 2, r * 0.11, r * 0.75)
          if (z % 40 === 0) sign(x, y - r, 0.42 * r, -side)
        })
      }
    }
    if (cy > 0) {
      for (const z of [12, distance]) {
        if (z + p.z > 130 || z + p.z < 0.6) continue
        for (const s of [-1, 1]) {
          surface('#2e145b', [s * 4.7, 0, -z], [s * 4.4, 0, -z], [s * 4.4, 5, -z], [s * 4.7, 5, -z])
          surface(mint, [s * 4.5, 0, -z], [s * 4.4, 0, -z], [s * 4.4, 5, -z], [s * 4.5, 5, -z])
        }
        surface('#1b1641', [-4.7, 5, -z], [4.7, 5, -z], [4.7, 3.8, -z], [-4.7, 3.8, -z])
        surface(pink, [-4.7, 3.9, -z], [4.7, 3.9, -z], [4.7, 3.8, -z], [-4.7, 3.8, -z])
        const pos = view(0, 4.38, -z)
        if (pos[2] > 0.5) {
          const [x, y] = project(pos)
          ctx.font = 'italic 900 ' + max(5, floor((0.84 * f) / pos[2])) + 'px monospace'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillStyle = z === distance ? mint : '#ffdc85'
          ctx.fillText(z === distance ? 'FINISH' : 'NEON RALLY', x, y)
        }
      }
    }
  }
  const arc = (r, a) => [Math.cos(a) * r, spring + Math.sin(a) * r, 0]
  const opening = [
    [width / 2, 0, 0],
    ...Array.from({ length: 43 }, (_, i) => arc(width / 2, (i / 42) * PI)),
    [-width / 2, 0, 0],
  ]
  function pit(live) {
    if (-p.z > 110 || (cy > 0.85 && p.z < -4)) return
    // Punch out only the road and sky. Everything nearer, including
    // the palms, gems and the player's scoreboard, is painted on top.
    if (live) {
      ctx.globalCompositeOperation = 'destination-out'
      surface('#000', ...opening)
      ctx.globalCompositeOperation = 'source-over'
    }
    for (const s of [-1, 1]) {
      surface(pink, [s * 1.8, 0, 0], [s * 2.1, 0, 0], [s * 2.1, 3.1, 0], [s * 1.8, 3.1, 0])
      surface(mint, [s * 1.8, 0, 0], [s * 1.87, 0, 0], [s * 1.87, 3.1, 0], [s * 1.8, 3.1, 0])
    }
    for (let i = 0; i < 42; i++) {
      const a = (i / 42) * PI,
        b = ((i + 1) / 42) * PI
      surface(i % 2 ? pink : '#ff96b1', arc(1.8, a), arc(2.1, a), arc(2.1, b), arc(1.8, b))
      surface(mint, arc(1.8, a), arc(1.87, a), arc(1.87, b), arc(1.8, b))
    }
  }
  // Once the view settles, only the small band of gems needs animation.
  // Isolating it avoids uploading the whole road for every twinkle.
  function placeOverlay(game) {
    let left = w,
      right = 0,
      top = h,
      bottom = 0
    for (const m of game.markers) {
      if (m.used) continue
      object(m.x, m.at, (x, y, r) => {
        left = min(left, floor(x - r - 2))
        right = max(right, Math.ceil(x + r + 2))
        top = min(top, floor(y - 1.7 * r - 2))
        bottom = max(bottom, Math.ceil(y + 2))
      })
    }
    left = max(0, left)
    top = max(0, top)
    overlay.width = max(1, min(w, right) - left)
    overlay.height = max(1, min(h, bottom) - top)
    Object.assign(overlay.style, {
      left: (100 * left) / w + '%',
      top: (100 * top) / h + '%',
      width: (100 * overlay.width) / w + '%',
      height: (100 * overlay.height) / h + '%',
    })
    glints.translate(-left, -top)
    overlay.hidden = false
  }
  function pickups(game, t) {
    for (const m of game.markers) {
      if (m.used) continue
      object(m.x, m.at, (x, y, r) => {
        if (m.gem) {
          const b = y - r * (1.05 + 0.09 * Math.sin(4 * t + m.at)),
            a = r * 0.48
          poly('#fa9855', [
            [x, b - a],
            [x + a * 0.76, b],
            [x, b + a],
            [x - a * 0.76, b],
          ])
          poly('#fff597', [
            [x, b - a],
            [x + a * 0.76, b],
            [x, b + 0.06 * a],
            [x - a * 0.76, b],
          ])
          poly('#ffef58', [
            [x, b - a],
            [x, b + a],
            [x - a * 0.76, b],
          ])
          rect('white', x - a * 0.24, b - a * 0.28, max(1, a * 0.22), max(1, a * 0.23))
        } else {
          const a = r * 0.88
          rect('#6b204d', x - a, y - a, 2 * a, a)
          rect('#fa4170', x - a, y - a, 2 * a, a * 0.18)
          for (let k = -2; k < 2; k++)
            poly('#ffd1bd', [
              [x + k * a * 0.45, y - 0.17 * a],
              [x + (k + 0.25) * a * 0.45, y - 0.77 * a],
              [x + (k + 0.7) * a * 0.45, y - 0.77 * a],
              [x + (k + 0.45) * a * 0.45, y - 0.17 * a],
            ])
        }
      })
    }
  }
  function coupe(game, steer, t, trim, star) {
    // A little pixel-art chase car, seen only after taking control.
    const s = min(w / 420, h / 355)
    ctx.save()
    ctx.translate(Math.round(w / 2 - steer * 6), Math.round(h * 0.78))
    ctx.scale(s, s)
    const boost = game.turbo > 0
    const c = game.crash ? '#ff536b' : trim || mint
    poly('#0d0a27', [
      [-66, 6],
      [-42, -19],
      [42, -19],
      [66, 6],
    ])
    rect('#36255d', -44, -36, 88, 32)
    for (const dir of [-1, 1]) {
      ctx.save()
      ctx.scale(dir, 1)
      rect('#070919', 35, -20, 19, 26)
      if (boost) {
        const trail = 30 + 10 * Math.sin(t * 51)
        poly('#209bfa', [
          [18, 0],
          [30, trail],
          [38, 0],
        ])
        poly(mint, [
          [23, 0],
          [29, trail * 0.7],
          [34, 0],
        ])
      }
      poly('#4c2497', [
        [0, -52],
        [30, -52],
        [43, -36],
        [57, -29],
        [54, -6],
        [0, -6],
      ])
      poly(c, [
        [0, -52],
        [31, -52],
        [48, -33],
        [0, -33],
      ])
      poly('#191535', [
        [0, -50],
        [27, -50],
        [37, -34],
        [0, -34],
      ])
      for (let i = 0; i < 4; i++) rect('#834b9f', 0, -48 + i * 4, 28 + i * 2, 1)
      poly('#ef5dba', [
        [0, -31],
        [51, -31],
        [59, -24],
        [0, -24],
      ])
      rect('#130d29', 0, -24, 53, 15)
      rect('#ff295f', 11, -22, 40, 9)
      for (let x = 14; x < 51; x += 8) rect('#ffe8c7', x, -21, 5, 6)
      rect('#3d2978', 0, -10, 52, 7)
      rect(c, 0, -6, 51, 2)
      rect('#0a0b19', 21, -4, 14, 6)
      rect(boost ? 'white' : '#7972b8', 23, -3, 10, 3)
      rect('#1d1840', 37, -38, 5, 10)
      rect(c, 0, -39, 56, 3)
      ctx.restore()
    }
    if (star) {
      for (const side of [-1, 1]) {
        rect('#ffcb47', side * 16 - 3, -51, 6, 16)
        rect('#fff6b0', side * 16 - 3, -32, 6, 7)
      }
      poly('#ffe06a', [
        [0, -27],
        [3, -20],
        [11, -19],
        [5, -14],
        [7, -6],
        [0, -10],
        [-7, -6],
        [-5, -14],
        [-11, -19],
        [-3, -20],
      ])
      rect('#fff9d0', -2, -19, 4, 4)
    } else {
      rect('#ffe07d', -9, -19, 18, 8)
      rect('#482257', -5, -17, 10, 3)
    }
    ctx.restore()
  }
  return (pose, game, door, t, star) => {
    p = pose
    sy = Math.sin(p.yaw)
    cy = Math.cos(p.yaw)
    sp = Math.sin(p.pitch)
    cp = Math.cos(p.pitch)
    f = h / 2 / Math.tan((p.fov * PI) / 360)
    // The horizon depends on rotation and FOV alone, not the car's position.
    // Reuse the road too while looking at a stationary live preview.
    const angles = [p.yaw, p.pitch, p.fov].join()
    const live = door.hasView('start')
    const key = [angles, p.x, p.y, p.z, live].join()
    const sceneryChanged = key !== trackKey
    if (sceneryChanged || door.active) stillAt = t + 0.2
    if (t > stillAt && !door.active) {
      if (overlay.hidden) {
        display.drawImage(track.canvas, 0, 0)
        placeOverlay(game)
      }
      ctx = glints
      glints.clearRect(0, 0, w, h)
      pickups(game, t)
      return
    }
    if (!overlay.hidden) overlay.hidden = true
    if (angles !== skyKey) {
      ctx = sunset
      sky(t)
      skyKey = angles
    }
    if (sceneryChanged) {
      ctx = track
      ctx.drawImage(sunset.canvas, 0, 0)
      course()
      pit(live)
      scenery(t)
      trackKey = key
    }
    ctx = display
    if (live) ctx.clearRect(0, 0, w, h)
    ctx.drawImage(track.canvas, 0, 0)
    pickups(game, t)
    if (door.active && cy > 0.8) {
      coupe(game, door.axes.side, t, door.player?.color, star)
      if (game.flash > 0) rect('#ffdf6944', 0, 0, w, h)
      if (game.crash > 0.6) rect('#ff437744', 0, 0, w, h)
    }
  }
}
