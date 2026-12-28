const white = 0xfff7dd,
  butter = 0xffdc92,
  peach = 0xffc3a3,
  cream = 0xfffadf,
  gold = 0xffb634,
  umber = 0xad5831,
  navy = 0x18416f,
  blue = 0x297bd4,
  teal = 0x079d93,
  red = 0xe0523a

function flowers({ add }, x, y, z, seed) {
  for (let i = 0; i < 3; i++) {
    const dx = x + 0.26 * (i - 1)
    add('ball', i === 1 ? 0x437738 : 0x76a33a, dx, y, z, 0.24, 0.16, 0.19, seed, i)
    for (let j = 0; j < 4; j++) {
      const a = j * 2.4 + seed
      add(
        'ball',
        [0xd72671, 0xfc4880, 0xff87a7][(i + j) % 3],
        dx + 0.14 * Math.sin(a),
        y + 0.12 * Math.cos(a),
        z + 0.135,
        0.106,
        0.09,
        0.094,
        j,
        i,
      )
    }
  }
}

function windowBox(kit, x, y, paint, blooms) {
  const { box } = kit
  box(white, x, y, 0.05, 1, 1.46, 0.14)
  box(navy, x, y, 0.135, 0.8, 1.26, 0.09)
  box(cream, x, y, 0.19, 0.063, 1.26, 0.04)
  box(cream, x, y + 0.09, 0.19, 0.8, 0.056, 0.04)
  for (const side of [-1, 1]) {
    const dx = x + side * 0.73
    box(paint, dx, y, 0.103, 0.404, 1.37, 0.111)
    for (let k = 0; k < 5; k++) box(paint, dx, y - 0.48 + k * 0.236, 0.19, 0.32, 0.173, 0.065, -0.28)
  }
  box(cream, x, y - 0.73, 0.13, 1.16, 0.112, 0.36)
  if (blooms) {
    box(0xc6593a, x, y - 0.584, 0.27, 0.97, 0.21, 0.31)
    flowers(kit, x, y - 0.405, 0.35, x + y)
  }
}

function entry({ add, box }, x, paint) {
  for (const [color, r, z] of [
    [white, 0.767, 0.059],
    [navy, 0.64, 0.117],
    [paint, 0.554, 0.166],
  ]) {
    box(color, x, 0.859, z, 2 * r, 1.77, 0.104)
    add('disk', color, x, 1.744, z - 0.013, r, 0.104, r, Math.PI / 2)
  }
  box(navy, x, 1.13, 0.235, 0.04, 2.31, 0.037)
  for (const s of [-1, 1]) {
    add('ball', gold, x + s * 0.17, 1.06, 0.26, 0.054, 0.09, 0.063)
    for (const y of [0.29, 1.43]) box(navy, x + s * 0.42, y, 0.229, 0.31, 0.067, 0.054)
  }
  box(cream, x, 0.069, 0.14, 1.68, 0.14, 0.42)
}

// These houses face the stalls along the quay. Their terracotta tiles
// follow the pitch of the two broad roof planes.
function house(kit, w, h, color, paint, corner = false) {
  const { box, at, add, sheet } = kit
  const depth = 2.4
  box(color, 0, h / 2 - 0.037, -depth / 2, w, h + 0.075, depth)
  box(cream, 0, h - 0.039, -depth / 2, w + 0.084, 0.172, depth + 0.14)
  const pitch = Math.atan2(0.67, w / 2)
  const span = Math.hypot(0.67, w / 2)
  for (const z of [0, -depth]) sheet(color, [-w / 2, h, z], [0, h + 0.67, z], [w / 2, h, z])
  for (const side of [-1, 1]) {
    box(0xe87545, (side * w) / 4, h + 0.37, -depth / 2, span + 0.22, 0.124, depth + 0.44, 0, 0, -side * pitch)
    for (let i = 0; i < 12; i++) {
      const tint = [0xd66439, 0xf68a55, 0xe16b3c, 0xf69056][(i + side + 1) % 4]
      box(tint, (side * w) / 4, h + 0.466, 0.118 - i * 0.24, span + 0.24, 0.112, 0.149, 0, 0, -side * pitch)
    }
  }
  add('pole', 0xf48c57, 0, h + 0.79, -depth / 2, 0.141, depth + 0.61, 0.141, Math.PI / 2)
  if (!paint) return
  if (w > 4) {
    entry(kit, 0.98, paint)
    windowBox(kit, -0.92, 1.55, paint, true)
  } else windowBox(kit, 0, 1.58, paint, true)
  if (h > 4) {
    const shift = w > 4 ? 1.08 : 0
    windowBox(kit, -shift, h - 1.16, paint, false)
    if (shift) windowBox(kit, shift, h - 1.16, paint, true)
  }
  if (corner) {
    at(-w / 2, 0, -depth / 2, -Math.PI / 2, () => {
      windowBox(kit, 0, 1.58, paint, true)
      windowBox(kit, 0, 3.57, paint, false)
    })
    at(0, 0, -depth, Math.PI, () => {
      windowBox(kit, -1.07, 3.48, paint, true)
      windowBox(kit, 1.07, 3.48, paint, false)
      windowBox(kit, 0, 1.42, paint, true)
    })
  }
}

function clock({ add, box }) {
  for (const [paint, z, size] of [
    [cream, 0.06, 1.056],
    [navy, 0.138, 0.941],
    [gold, 0.185, 0.861],
    [cream, 0.238, 0.802],
  ])
    add('disk', paint, 0, 0, z, size, 0.081, size, Math.PI / 2)
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    box(navy, -0.66 * Math.sin(a), 0.66 * Math.cos(a), 0.29, 0.045, i % 3 ? 0.09 : 0.18, 0.05, 0, 0, a)
  }
  box(navy, -0.156, 0.1, 0.306, 0.081, 0.49, 0.057, 0, 0, 1)
  box(navy, 0.22, 0.14, 0.315, 0.06, 0.649, 0.061, 0, 0, -1)
  add('ball', red, 0, 0, 0.36, 0.109, 0.109, 0.066)
}

function belfry(kit) {
  const { add, box, at } = kit
  box(white, 0, 2.42, -1.43, 3.36, 4.94, 2.86)
  entry(kit, 0, blue)
  at(0, 3.67, 0, 0, () => clock(kit))
  for (const side of [-1, 1]) {
    box(butter, side * 1.48, 2.4, 0.039, 0.21, 4.8, 0.14)
    box(cream, side * 1.48, 0.42, 0.04, 0.35, 0.84, 0.23)
  }
  for (const h of [4.85, 6.96]) {
    box(blue, 0, h - 0.055, -1.43, 3.44, 0.19, 3)
    box(cream, 0, h + 0.075, -1.43, 3.68, 0.135, 3.24)
  }
  for (const x of [-1.24, 1.24])
    for (const z of [-0.35, -2.49]) {
      box(white, x, 5.86, z, 0.38, 1.99, 0.43)
      for (const h of [5.08, 6.62]) box(butter, x, h, z, 0.58, 0.25, 0.6)
    }
  // A visible clapper and flared lip distinguish the bell from the roof.
  box(umber, 0, 6.53, -1.38, 0.115, 0.69, 0.115)
  add('ball', gold, 0, 6.17, -1.38, 0.523, 0.52, 0.523)
  add('pot', gold, 0, 5.95, -1.38, 0.676, 0.61, 0.676, Math.PI)
  add('pole', 0xe98225, 0, 5.667, -1.38, 0.728, 0.145, 0.728)
  add('ball', 0xab511b, 0, 5.52, -1.38, 0.173, 0.23, 0.173)
  add('cone', blue, 0, 7.87, -1.43, 1.887, 1.59, 1.661, 0, Math.PI / 8)
  add('pole', gold, 0, 8.674, -1.43, 0.063, 0.68, 0.063)
  add('ball', gold, 0, 8.701, -1.43, 0.186, 0.18, 0.186)
  add('gem', gold, 0, 9.039, -1.43, 0.14, 0.24, 0.14)
}

export function buildLane(kit) {
  const { at } = kit
  at(14, 0, -10.021, 0, () => belfry(kit))
  at(10.978, 0, -10.17, 0, () => house(kit, 3.29, 4.46, peach, null))
  // The last townhouse hides all but a sliver of the end wall.
  kit.add('pot', 0xc6593a, 11.85, 0.33, -9.99, 0.369, 0.73, 0.369)
  kit.add('gem', 0x396d39, 11.85, 1.86, -9.96, 0.435, 1.52, 0.435)
  kit.add('gem', 0x749c3a, 11.88, 2.73, -9.96, 0.358, 1.277, 0.358)
  at(17.33, 0, -10.12, 0, () => house(kit, 3.4, 3.21, butter, teal))
  at(11.19, 0, 1.594, Math.PI / 2, () => house(kit, 4.7, 4.72, white, blue, true))
  at(11.1, 0, -3.076, Math.PI / 2, () => house(kit, 4.64, 3.24, peach, teal))
  at(11.24, 0, -7.709, Math.PI / 2, () => house(kit, 4.6, 5.26, butter, blue))
}
