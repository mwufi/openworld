import kit from '../../examples/market/kit.json' with { type: 'json' }
import market from '../../examples/market/layout.json' with { type: 'json' }
import { checkPlot } from '../../sdk/plot.js'

// The drawing shares the example's kit, footprints and actual validation.
// A lightweight isometric view also works in a browser without WebGL.
export function illustration(canvas, status) {
  const c = canvas.getContext('2d')
  const colors = {
    noodles: ['#ffb761', '#ff666f', '#913259'],
    tea: ['#5df5e4', '#399bd6', '#4741a0'],
    arcade: ['#ff9fdd', '#e059bc', '#673582'],
  }
  const pt = (x, z, h = 0) => [278 + (x - z) * 43, 87 + (x + z) * 21 - h]
  function poly(color, ...points) {
    c.fillStyle = color
    c.beginPath()
    for (const point of points) c.lineTo(...point)
    c.closePath()
    c.fill()
  }
  function block(x, z, w, d, h, t, colors) {
    const [a, b, e] = colors
    const face = (x, z, y) => pt(x, z, y)
    poly(b, face(x, z + d, h), face(x + w, z + d, h), face(x + w, z + d, h + t), face(x, z + d, h + t))
    poly(e, face(x + w, z, h), face(x + w, z + d, h), face(x + w, z + d, h + t), face(x + w, z, h + t))
    poly(a, face(x, z, h + t), face(x + w, z, h + t), face(x + w, z + d, h + t), face(x, z + d, h + t))
  }
  function glow([x, y], radius, color) {
    const colorRamp = c.createRadialGradient(x, y, 0, x, y, radius)
    colorRamp.addColorStop(0, color)
    colorRamp.addColorStop(1, color.slice(0, 7) + '00')
    c.fillStyle = colorRamp
    c.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  }
  const dark = ['#464279', '#292451', '#191739']
  const white = ['#fffede', '#ffe9ab', '#ff997a']
  const lit = ['#e8ffcb', '#c3ff9d', '#70e9bc']
  function drawItem({ piece, x, z, turn }) {
    if (piece === 'gate') {
      const [a, b] = pt(x + 0.5, z + 0.38)
      glow([a, b - 44], 85, '#82f8bb55')
      c.save()
      c.translate(a, b)
      c.transform(1, 0.49, 0, 1, 0, 0)
      for (let r = 9; r >= 0; r -= 3) {
        c.lineWidth = 6
        c.fillStyle = r === 0 ? '#2b2b65' : '#539cb0'
        c.strokeStyle = r === 0 ? '#dcffac' : '#75cabb'
        c.beginPath()
        c.moveTo(-24 + r, -r)
        c.lineTo(-24 + r, -52 - r)
        c.arc(r, -52 - r, 24, Math.PI, 0)
        c.lineTo(24 + r, -r)
        c.fill()
        c.stroke()
      }
      c.restore()
      glow([a, b - 40], 37, '#91ffa853')
      return
    }
    if (piece === 'lantern' || piece === 'tree') {
      x += 0.5
      z += 0.5
      const tree = piece === 'tree'
      block(x - 0.28, z - 0.28, 0.56, 0.56, 0, 9, dark)
      block(x - 0.06, z - 0.06, 0.12, 0.12, 9, 42, ['#e6add6', '#ba6697', '#693774'])
      if (tree) {
        for (const [u, v, y, s, p] of [
          [-0.22, 0, 33, 0.58, 0],
          [0.23, 0.04, 36, 0.64, 1],
          [0, 0.25, 43, 0.68, 0],
          [0, -0.2, 50, 0.73, 1],
          [-0.08, 0.02, 62, 0.61, 0],
        ]) {
          block(
            x + u - s / 2,
            z + v - s / 2,
            s,
            s,
            y,
            13,
            p ? ['#ff99c9', '#e365a9', '#b04797'] : ['#ffbcdb', '#ef71ac', '#c354a4'],
          )
        }
      } else {
        glow(pt(x, z, 49), 37, '#ffc36ca0')
        block(x - 0.14, z - 0.14, 0.28, 0.28, 39, 18, white)
        block(x - 0.2, z - 0.2, 0.4, 0.4, 56, 4, dark)
      }
      return
    }
    const vending = piece === 'arcade'
    const w = vending || turn % 2 ? 1 : 2,
      d = vending || !(turn % 2) ? 1 : 2
    const tint = colors[piece],
      height = vending ? 76 : 56
    block(x + 0.06, z + 0.06, w - 0.12, d - 0.12, 0, height, dark)
    block(x + 0.03, z + 0.03, w - 0.06, d - 0.06, 2, 5, tint)
    block(x + 0.06, z + 0.06, w - 0.12, d - 0.12, 18, 20, white)
    block(x + 0.035, z + 0.035, w - 0.07, d - 0.07, 17, 4, tint)
    for (let j = 0; j < w * 3; j++) block(x + 0.08 + j * 0.31, z + d - 0.1, 0.055, 0.06, 19, 21, dark)
    for (let j = 0; j < d * 3; j++) block(x + w - 0.1, z + 0.08 + j * 0.31, 0.06, 0.055, 19, 21, dark)
    block(x - 0.02, z - 0.02, w + 0.04, d + 0.04, 39, 6, tint)
    if (vending) {
      block(x + 0.15, z + 0.95, 0.7, 0.04, 46, 21, ['#b3fdff', '#54f6ff', '#1cb2db'])
      block(x + 0.24, z + 0.98, 0.27, 0.04, 51, 9, dark)
      block(x + 0.68, z + 0.98, 0.07, 0.04, 50, 4, white)
    } else {
      for (let j = 0; j < w * 4; j++)
        block(x + j * 0.25, z + d - 0.18, 0.25, 0.24, 41, 7, j % 2 ? white : tint)
      for (let j = 0; j < d * 4; j++)
        block(x + w - 0.18, z + j * 0.25, 0.24, 0.25, 41, 7, j % 2 ? white : tint)
    }
    block(x - 0.055, z - 0.055, w + 0.11, d + 0.11, height - 3, 7, tint)
    block(x + 0.06, z + 0.06, w - 0.12, d - 0.12, height + 4, 3, dark)
    if (vending) return
    // Roof signs, a steam vent and a light strip.
    block(x + 0.14, z + 0.16, 0.36, 0.36, height + 7, 8, ['#baa0f0', '#7768a5', '#494677'])
    if (w > 1) {
      block(x + 0.36, z + 0.55, 1.34, 0.14, height + 6, 19, tint)
      for (let i = 0; i < 6; i++) block(x + 0.5 + i * 0.19, z + 0.69, 0.115, 0.03, height + 11, 7, white)
    } else {
      block(x + 0.58, z + 0.38, 0.16, 1.2, height + 6, 21, tint)
      for (let i = 0; i < 5; i++) block(x + 0.74, z + 0.5 + i * 0.21, 0.03, 0.12, height + 10, 9, white)
    }
  }
  function render(choice) {
    c.setTransform(2, 0, 0, 2, 0, 0)
    c.clearRect(0, 0, 600, 404)
    const items = choice === 'empty' ? [] : market.items.slice()
    if (choice === 'blocked') for (let x = 0; x < 7; x++) items.push({ piece: 'lantern', x, z: 3, turn: 0 })
    const result = checkPlot(kit, { ...market, items })
    glow([300, 218], 252, '#7865dc78')
    for (let i = 0; i < 50; i++) {
      c.fillStyle = ['#dbd1ff', '#8176c9', '#c5f99e'][i % 3]
      const x = (53 * i * i + 33 * i + 11) % 590,
        y = ((47 * i + 23) % 355) + 18
      c.fillRect(x, y, i % 7 ? 1.3 : 3, i % 7 ? 1.3 : 3)
    }
    block(0, 0, 7, 6, -32, 28, ['#373360', '#262348', '#312561'])
    block(0, 0, 7, 6, -15, 3, ['#555580', '#5b52a0', '#8875d8'])
    block(0, 0, 7, 6, -9, 9, dark)
    for (let x = 0; x < 7; x++)
      for (let z = 0; z < 6; z++) {
        const unsafe = !result.ok && z === 3
        const fill = unsafe ? '#bb4561' : (x + z) % 2 ? '#605c9c' : '#56518d'
        block(x + 0.014, z + 0.014, 0.972, 0.972, 0, 3, [fill, '#8c83c2', '#7579bf'])
      }
    if (result.ok)
      for (const [x, z] of result.route) {
        block(x + 0.08, z + 0.08, 0.84, 0.84, 3, 2, ['#92a884', '#63708b', '#748682'])
        block(x + 0.41, z + 0.41, 0.18, 0.18, 5, 3, lit)
      }
    const draw = [...items, { piece: 'gate', x: 3, z: 0 }]
    draw.sort((a, b) => a.x + a.z - b.x - b.z).forEach(drawItem)
    if (!result.ok) {
      const [x1, y1] = pt(0, 3.5, 62),
        [x2, y2] = pt(7, 3.5, 62)
      c.lineWidth = 4
      c.strokeStyle = '#ff7c8c'
      c.beginPath()
      c.moveTo(x1, y1)
      c.lineTo(x2, y2)
      c.stroke()
    }
    status.classList.toggle('bad', !result.ok)
    status.textContent = result.ok
      ? 'Path open  ·  ' + items.length + ' objects  ·  ' + result.cost + ' / ' + kit.budget + ' points'
      : result.error.message
  }
  for (const button of document.querySelectorAll('[data-scene]'))
    button.onclick = () => {
      for (const b of document.querySelectorAll('[data-scene]'))
        b.setAttribute('aria-pressed', String(b === button))
      render(button.dataset.scene)
    }
  render('live')
}
