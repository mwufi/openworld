const water = -3.9,
  ivory = 0xfff3cc,
  ochre = 0xffad22,
  rope = 0xaa6b45,
  timber = 0x7d3d2a,
  navy = 0x183d67,
  coral = 0xff4c35,
  azure = 0x167ed1

// Frames run from the stern to the prow. Flare the sides out as they
// rise, then lay the gunwales and a flush wooden deck over the last strake.
function hull({ sheet, add }, color, trim) {
  const frames = [
    [-3.45, 0.74, 0.28],
    [-2.35, 1.13, 0.09],
    [-0.25, 1.28, 0],
    [1.5, 1.11, 0.04],
    [2.96, 0.57, 0.26],
    [3.9, 0.04, 0.58],
  ]
  let last
  for (const [paint, level, flare] of [
    [navy, -0.28, 0.68],
    [navy, 0.18, 0.86],
    [color, 0.72, 0.95],
    [ivory, 0.86, 0.97],
    [trim, 1, 1],
    [timber, 1.1, 1],
  ]) {
    const port = frames.map(([x, beam, rise]) => [
      x * (0.7 + flare * 0.3),
      level + rise * flare,
      -beam * flare,
    ])
    const starboard = port.map(([x, y, z]) => [x, y, -z])
    const points = port.concat(starboard.reverse())
    if (last) {
      for (let i = 0; i < points.length; i++) {
        const j = (i + 1) % points.length
        sheet(paint, last[i], last[j], points[j], points[i])
      }
    }
    last = points
  }
  for (let i = 0; i < frames.length - 1; i++)
    sheet(0xd79150, last[i], last[i + 1], last.at(-2 - i), last.at(-1 - i))

  // A shallow crescent of darker water tucks the boat into the sea.
  add('pole', 0x0f91a8, 0, 0.01, 0, 4.21, 0.021, 1.54)
}

function lifeRing({ rod }, x, y, z) {
  const p = (i) => [x + 0.31 * Math.cos((i * Math.PI) / 6), y + 0.31 * Math.sin((i * Math.PI) / 6), z]
  for (let i = 0; i < 12; i++) rod(i % 3 === 1 ? ivory : coral, p(i), p(i + 1), 0.135)
}

function pennant({ rod, sheet, add }, x, y, color) {
  rod(timber, [x, y - 0.72, 0], [x, y, 0], 0.069)
  sheet(color, [x, y, 0], [x - 1.8, y - 0.22, 0.12], [x, y - 0.52, 0])
  add('ball', ochre, x, y + 0.055, 0, 0.105, 0.11, 0.105)
}

// Narrow panels follow a curved leech. Each cross-section is folded at
// the middle so the two sails catch the light from several directions.
function sail({ sheet }, root, extent, foot, height, hem, stripes) {
  const [x, y] = root
  const p = (u, v) => [
    x + (1 - v) * u * extent,
    y + height * v + (1 - v) * u * foot,
    hem + 0.45 * (1 - v) * (Math.sin(Math.PI * u) + u * 0.42),
  ]
  let from = 0
  for (const [to, paint] of stripes) {
    for (const u of [0, 0.5]) {
      const a = p(u, from),
        b = p(u + 0.5, from),
        c = p(u + 0.5, to)
      if (to === 1) sheet(paint, a, b, c)
      else sheet(paint, a, b, c, p(u, to))
    }
    from = to
  }
}

function sloop(kit) {
  const { box, rod, add } = kit
  hull(kit, 0x028dae, ochre)
  add('pole', timber, 0.58, 5.29, 0, 0.108, 8.42, 0.108)
  rod(timber, [0.58, 2.85, 0], [-3.5, 3.08, 0.21], 0.114)
  rod(rope, [0.58, 8.95, 0], [3.99, 1.57, 0], 0.046)
  rod(rope, [0.58, 9.2, 0], [-3.37, 1.33, 0], 0.035)
  sail(kit, [0.41, 2.94], -3.92, 0.23, 6.07, 0, [
    [0.075, coral],
    [0.132, ochre],
    [0.49, ivory],
    [0.59, coral],
    [0.62, ochre],
    [0.93, ivory],
    [1, coral],
  ])
  sail(kit, [0.74, 2.12], 2.94, -0.23, 6.37, 0, [
    [0.12, azure],
    [0.19, ivory],
    [0.54, coral],
    [0.61, ochre],
    [0.68, ivory],
    [1, coral],
  ])
  pennant(kit, 0.58, 9.72, coral)
  box(ivory, -0.45, 1.39, 0, 2.5, 0.64, 1.61)
  box(navy, -0.45, 1.75, 0, 2.68, 0.13, 1.77)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++)
      add('pole', navy, -1.12 + i * 0.65, 1.43, side * 0.82, 0.163, 0.04, 0.163, Math.PI / 2)
    rod(rope, [0.58, 7.14, 0], [1.45, 1.17, side * 1.03], 0.036)
    lifeRing(kit, -2.31, 1.27, side * 1.1)
    box(navy, 0.81, 1.46, side * 0.35, 0.032, 0.29, 0.5)
    for (const x of [-1.36, 0.18, 1.39]) {
      rod(ivory, [x, 1.15, side * 1.03], [x, 0.8, side * 1.28], 0.035)
      add('ball', ivory, x, 0.62, side * 1.28, 0.16, 0.34, 0.16)
    }
  }
}

function trawler(kit) {
  const { box, rod, add } = kit
  hull(kit, 0xd74432, azure)
  box(ivory, 0.56, 1.72, 0, 2.64, 1.41, 1.89)
  box(navy, 0.56, 2.65, 0, 2.52, 0.87, 1.81)
  for (const x of [-0.72, 0.16, 1.03, 1.84]) box(ivory, x, 2.65, 0, 0.09, 0.88, 1.88)
  box(ivory, 0.56, 2.65, 0, 2.65, 0.88, 0.095)
  box(azure, 0.56, 2.195, 0, 2.76, 0.086, 2.01)
  for (const side of [-1, 1]) {
    box(navy, -0.3, 1.64, side * 0.945, 0.59, 1.03, 0.05)
    lifeRing(kit, 0.95, 1.78, side * 1.02)
    for (const x of [-1.5, -1.97, -2.44, -2.91]) {
      const z = side * (1.43 + x * 0.13)
      rod(rope, [x, 1.26, z * 0.9], [x, 0.72, z], 0.03)
      add('ball', ochre, x, 0.62, z, 0.21, 0.27, 0.21)
    }
  }
  box(azure, 0.56, 3.09, 0, 3.09, 0.2, 2.28)
  box(ivory, 0.56, 3.21, 0, 2.91, 0.095, 2.17)
  add('pole', navy, 0.91, 3.53, 0, 0.22, 0.7, 0.22)
  add('pole', coral, 0.91, 3.9, 0, 0.25, 0.24, 0.25)
  rod(timber, [-1.05, 1.13, 0], [-1.05, 6.2, 0], 0.15)
  rod(timber, [-1.05, 3.38, 0], [-3.8, 4.36, 0], 0.118)
  rod(rope, [-1.05, 6.1, 0], [-3.8, 4.36, 0], 0.042)
  rod(rope, [-1.05, 6.1, 0], [3.9, 1.68, 0], 0.044)
  rod(rope, [-3.72, 4.32, 0], [-3.72, 2.13, 0], 0.054)
  add('ball', ochre, -3.72, 2.02, 0, 0.2, 0.24, 0.2)
  pennant(kit, -1.05, 6.48, azure)
  for (const z of [-0.55, 0.55]) {
    add('pot', 0xb76634, -2.16, 1.51, z, 0.37, 0.66, 0.37)
    for (const h of [1.38, 1.7]) add('pole', navy, -2.16, h, z, 0.361, 0.073, 0.361)
  }
}

function skiff(kit, color) {
  const { add, rod } = kit
  add('pot', navy, 0, 0.1, 0, 2.64, 0.53, 0.86)
  add('pot', color, 0, 0.42, 0, 2.76, 0.18, 0.9)
  rod(timber, [0, 0.38, 0], [0, 5.9, 0], 0.09)
  sail(kit, [-0.11, 1.1], -2.64, 0.15, 4.45, 0, [
    [0.18, color],
    [0.71, ivory],
    [0.85, color],
    [1, ivory],
  ])
  sail(kit, [0.13, 0.78], 2.16, -0.055, 4.03, 0, [
    [0.18, ivory],
    [1, color],
  ])
  pennant(kit, 0, 5.96, color)
}

export function buildBoats(kit) {
  const { at, rod, add } = kit
  at(28.6, water, 0.4, -0.96, () => sloop(kit))
  at(51, water, 13.4, -1.21, () => skiff(kit, ochre))
  at(63, water, -4.7, 1.92, () => skiff(kit, 0x04ad9e))
  at(25.85, water, 11.58, 0.77, () => trawler(kit))
  rod(rope, [30.2, -1.88, 4.34], [30.83, -2.27, 3.59], 0.062)
  rod(rope, [28.1, -1.88, 7.66], [28.65, -2.27, 8.87], 0.062)
  for (const [x, z, c] of [
    [32, -5, coral],
    [37, -4, ochre],
    [40, 14, coral],
    [41, 18, ochre],
    [22, 2, coral],
  ]) {
    add('ball', c, x, water + 0.15, z, 0.34, 0.48, 0.34)
    add('pole', ivory, x, water + 0.26, z, 0.321, 0.155, 0.321)
    add('pole', navy, x, water + 0.64, z, 0.057, 0.26, 0.057)
  }
}
