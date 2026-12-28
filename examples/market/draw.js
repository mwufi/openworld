import station from './kit.json' with { type: 'json' }

// Both the browser and the server draw only game-owned, known pieces.
// Unfamiliar kits get a scale model using the kit's actual footprints.
export function isMarket(kit) {
  return (
    ['columns', 'rows', 'kit', 'plot', 'meters', 'budget', 'entry', 'exit', 'reserved'].every(
      (k) => JSON.stringify(kit[k]) === JSON.stringify(station[k]),
    ) &&
    kit.pieces.length === station.pieces.length &&
    station.pieces.every((piece) =>
      kit.pieces.some((other) => Object.keys(piece).every((k) => other[k] === piece[k])),
    )
  )
}

function projection({ columns, rows }) {
  const scale = Math.min(1, 13 / (columns + rows))
  return { scale, left: 300 - 21.5 * (columns - rows) * scale, top: 224 - 10.5 * (columns + rows) * scale }
}

export function tileAt(kit, u, v) {
  const { left, top, scale } = projection(kit)
  const x = (u * 600 - left) / (43 * scale),
    y = (v * 404 - top + 3 * scale) / (21 * scale)
  return [Math.floor((x + y) / 2), Math.floor((y - x) / 2)]
}

export function along(route, progress) {
  const i = Math.min(1, Math.max(0, progress)) * (route.length - 1)
  const a = route[Math.floor(i)],
    b = route[Math.ceil(i)]
  return a.map((v, k) => v + (b[k] - v) * (i % 1))
}

export function drawDistrict(
  c,
  kit,
  items,
  result,
  {
    time = 0,
    walker,
    blocked = false,
    sign,
    background = false,
    cursor,
    path = true,
    solo = false,
    picking = false,
    ghost,
    remove = -1,
    detail = false,
  } = {},
) {
  c.save()
  c.setTransform(c.canvas.width / 600, 0, 0, c.canvas.height / 404, 0, 0)
  c.clearRect(0, 0, 600, 404)
  if (background) {
    const gradient = c.createLinearGradient(0, 0, 0, 404)
    gradient.addColorStop(0, '#131329')
    gradient.addColorStop(1, '#302157')
    c.fillStyle = gradient
    c.fillRect(0, 0, 600, 404)
  }
  const market = isMarket(kit)
  const shapes = new Map(kit.pieces.map((p, index) => [p.id, { ...p, index }]))
  const colors = {
    noodles: ['#ffb761', '#ff666f', '#913259'],
    tea: ['#5df5e4', '#399bd6', '#4741a0'],
    arcade: ['#ff9fdd', '#e059bc', '#673582'],
  }
  const { columns, rows, exit } = kit
  const { left, top, scale } = projection(kit)
  let pick
  const pt = (x, z, h = 0) => [left + (x - z) * 43 * scale, top + ((x + z) * 21 - h) * scale]
  function poly(color, ...points) {
    c.fillStyle = pick || color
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
    if (picking) return
    const colorRamp = c.createRadialGradient(x, y, 0, x, y, radius)
    colorRamp.addColorStop(0, color)
    colorRamp.addColorStop(1, color.slice(0, 7) + '00')
    c.fillStyle = colorRamp
    c.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  }
  const dark = ['#464279', '#292451', '#191739']
  const white = ['#fffede', '#ffe9ab', '#ff997a']
  const lit = ['#e8ffcb', '#c3ff9d', '#70e9bc']
  function drawItem({ piece, x, z, turn, role }) {
    if (role === 'walker') {
      const [a, b] = pt(x + 0.5, z + 0.5, 6)
      c.save()
      c.translate(a, b)
      c.scale(scale, scale)
      c.fillStyle = '#21153388'
      c.beginPath()
      c.ellipse(0, 0, 12, 5, 0, 0, 2 * Math.PI)
      c.fill()
      c.translate(0, Math.sin(time * Math.PI * 8) * 2 - 3)
      for (const i of [-1, 1]) {
        c.fillStyle = '#4c427e'
        c.fillRect(i * 5 - 3, -11, 6, 10 + i * Math.sin(time * Math.PI * 8) * 4)
      }
      c.fillStyle = '#ef6173'
      c.fillRect(-8, -23, 16, 14)
      c.fillStyle = '#ffcf7a'
      c.fillRect(-9, -22, 18, 4)
      c.fillStyle = '#fff6d2'
      c.beginPath()
      c.roundRect(-12, -40, 24, 20, 7)
      c.fill()
      c.fillStyle = '#292451'
      c.beginPath()
      c.roundRect(-5, -36, 16, 12, 4)
      c.fill()
      c.fillStyle = '#8ef7eb'
      c.fillRect(-2, -33, 2, 5)
      c.fillRect(6, -33, 2, 5)
      c.restore()
      return
    }
    if (!role && !market) {
      const shape = shapes.get(piece)
      const w = turn % 2 ? shape.depth : shape.width,
        d = turn % 2 ? shape.width : shape.depth
      const tint = [colors.noodles, colors.tea, colors.arcade][shape.index % 3]
      block(x + 0.04, z + 0.04, w - 0.08, d - 0.08, 3, 25, tint)
      block(x + 0.12, z + 0.12, w - 0.24, d - 0.24, 28, 5, dark)
      return
    }
    if (role === 'gate') {
      const [a, b] = pt(x + 0.5, z + 0.38)
      glow([a, b - 44], (82 + Math.sin(time * 4) * 7) * scale, '#82f8bb55')
      c.save()
      c.translate(a, b)
      c.scale(scale, scale)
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
      glow([a, b - 40], 37 * scale, '#91ffa853')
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
  if (solo) {
    const item = items[0],
      shape = shapes.get(item.piece)
    const [x, y] = pt(
      (item.turn % 2 ? shape.depth : shape.width) / 2,
      (item.turn % 2 ? shape.width : shape.depth) / 2,
    )
    const h = market ? (item.piece === 'lantern' ? 60 : 81) : 32
    const sum = shape.width + shape.depth
    const zoom = (0.92 * Math.min(c.canvas.width / (43 * sum), c.canvas.height / (21 * sum + h))) / scale
    c.setTransform(
      zoom,
      0,
      0,
      zoom,
      c.canvas.width / 2 - x * zoom,
      c.canvas.height / 2 - (y - (h * scale) / 2) * zoom,
    )
    drawItem(item)
    c.restore()
    return
  }
  const order = (a, b) => a.x + a.z - b.x - b.z
  if (picking) {
    items
      .map((item, index) => ({ ...item, index }))
      .sort(order)
      .forEach((item) => {
        pick = '#' + (item.index + 1).toString(16).padStart(6, '0')
        drawItem(item)
      })
    c.restore()
    return
  }
  glow([300, 218], 252, '#7865dc78')
  for (let i = 0; i < 50; i++) {
    c.fillStyle = ['#dbd1ff', '#8176c9', '#c5f99e'][i % 3]
    const x = (53 * i * i + 33 * i + 11) % 590,
      y = ((47 * i + 23) % 355) + 18
    c.fillRect(x, y + Math.sin(i + time) * 4, i % 7 ? 1.3 : 3, i % 7 ? 1.3 : 3)
  }
  block(0, 0, columns, rows, -32, 28, ['#373360', '#262348', '#312561'])
  block(0, 0, columns, rows, -15, 3, ['#555580', '#5b52a0', '#8875d8'])
  block(0, 0, columns, rows, -9, 9, dark)
  if (detail) {
    for (let i = 0; i < columns; i++)
      block(i + 0.18, rows, 0.42, 0.025, -25, 3, i % 2 ? colors.arcade : colors.tea)
    for (let i = 0; i < rows; i++)
      block(columns, i + 0.15, 0.025, 0.55, -25, 3, i % 2 ? colors.tea : colors.arcade)
  }
  for (let x = 0; x < columns; x++)
    for (let z = 0; z < rows; z++) {
      const unsafe = blocked && z === 3
      const fill =
        cursor && cursor[0] === x && cursor[1] === z
          ? '#e4eeca'
          : unsafe
            ? '#bb4561'
            : (x + z) % 2
              ? '#605c9c'
              : '#56518d'
      block(x + 0.014, z + 0.014, 0.972, 0.972, 0, 3, [fill, '#8c83c2', '#7579bf'])
    }
  if (result.ok && path)
    for (const [x, z] of result.route) {
      block(x + 0.08, z + 0.08, 0.84, 0.84, 3, 2, ['#92a884', '#63708b', '#748682'])
      block(x + 0.41, z + 0.41, 0.18, 0.18, 5, 3, lit)
    }
  const draw = [...items, { role: 'gate', x: exit[0], z: exit[1] }]
  if (walker) draw.push({ role: 'walker', x: walker[0], z: walker[1] })
  if (ghost) draw.push(ghost)
  draw.sort(order).forEach((item) => {
    if (item === ghost || item === items[remove]) c.globalAlpha = 0.52
    drawItem(item)
    c.globalAlpha = 1
  })
  if (cursor) {
    const [x, z] = cursor
    c.strokeStyle = ghost || remove !== -1 ? '#d1ffad' : '#ffb3a2'
    c.lineWidth = 2
    c.beginPath()
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ])
      c.lineTo(...pt(x + u, z + v, 8))
    c.closePath()
    c.stroke()
  }
  if (blocked) {
    const [x1, y1] = pt(0, 3.5, 62),
      [x2, y2] = pt(7, 3.5, 62)
    c.lineWidth = 4
    c.strokeStyle = '#ff7c8c'
    c.beginPath()
    c.moveTo(x1, y1)
    c.lineTo(x2, y2)
    c.stroke()
  }

  if (sign) {
    c.save()
    c.translate(464, 36)
    c.transform(1, 0.24, 0, 1, 0, 0)
    c.fillStyle = '#413264'
    c.fillRect(16, 54, 5, 43)
    c.fillRect(42, 54, 5, 43)
    c.fillStyle = '#ef91db'
    c.fillRect(-5, -5, 74, 74)
    c.fillStyle = '#191736'
    c.fillRect(-3, -3, 70, 70)
    c.imageSmoothingEnabled = false
    c.drawImage(sign, 0, 0, 64, 64)
    c.restore()
  }
  c.restore()
}
