const cream = 0xfff3d4,
  timber = 0x8d4229,
  clay = 0xcc6033,
  blue = 0x1c6ec9,
  gold = 0xffad20

function umbrella({ add, sheet }) {
  add('pole', timber, 0, 1.51, 0, 0.051, 3.02, 0.051)
  add('ball', gold, 0, 3.04, 0, 0.105, 0.143, 0.105)
  const point = (i, y, r) => [r * Math.sin((i * Math.PI) / 6), y, r * Math.cos((i * Math.PI) / 6)]
  for (let i = 0; i < 12; i++) {
    const paint = i % 2 ? cream : 0xff4934
    const a = point(i, 2.52, 1.68),
      b = point(i + 1, 2.52, 1.68)
    sheet(paint, [0, 3, 0], a, b)
    sheet(paint, a, b, point(i + 1, 2.39, 1.68), point(i + 0.5, 2.31, 1.635), point(i, 2.39, 1.68))
  }
}

function chair({ box }, paint) {
  box(paint, 0, 0.49, 0.85, 0.5, 0.087, 0.49)
  for (const sign of [-1, 1]) {
    box(timber, 0.201 * sign, 0.238, 0.66, 0.065, 0.473, 0.066)
    box(timber, 0.201 * sign, 0.532, 1.04, 0.065, 1.064, 0.066)
  }
  for (const y of [0.73, 0.95]) box(paint, 0, y, 1.041, 0.529, 0.15, 0.085)
}

function table(kit, paint) {
  const { at, add, rod } = kit
  add('pole', timber, 0, 0.424, 0, 0.093, 0.856, 0.093)
  add('pole', timber, 0, 0.084, 0, 0.334, 0.16, 0.334)
  add('disk', paint, 0, 0.825, 0, 0.617, 0.107, 0.617)
  add('disk', cream, 0, 0.893, 0, 0.573, 0.043, 0.573)
  for (const sign of [-1, 1]) {
    at(0, 0, 0, sign < 0 ? Math.PI : 0, () => {
      chair(kit, paint)
      add('pole', paint, 0.113, 0.925, 0.36, 0.14, 0.024, 0.14)
      add('pot', cream, 0.113, 1.004, 0.36, 0.087, 0.135, 0.087)
      add('pole', timber, 0.113, 1.077, 0.36, 0.075, 0.011, 0.075)
      rod(cream, [0.153, 1.015, 0.36], [0.245, 1.015, 0.36], 0.049)
    })
  }
  add('pole', paint, -0.361, 0.941, -0.03, 0.148, 0.057, 0.148)
  for (const x of [-0.432, -0.307]) add('ball', gold, x, 1.02, -0.027, 0.078, 0.074, 0.106)
}

function lemonTree({ add, rod }) {
  // Keep the canopy below the view of the lighthouse from the square.
  add('pot', clay, 0, 0.293, 0, 0.487, 0.604, 0.487)
  add('pole', 0xe98743, 0, 0.565, 0, 0.518, 0.114, 0.518)
  add('pole', timber, 0, 0.625, 0, 0.479, 0.026, 0.479)
  rod(timber, [0, 0.61, 0], [0.06, 1.397, -0.09], 0.113)
  add('ball', 0x77a23c, 0, 1.666, -0.03, 0.655, 0.471, 0.616)
  const greens = [0x629c45, 0x92ae36, 0x447935, 0x70a83c]
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4
    const x = Math.sin(a),
      z = Math.cos(a),
      y = 1.365 + 0.127 * Math.sin(i * 4)
    rod(timber, [0.05, 0.865, -0.058], [0.43 * x, y, 0.43 * z], 0.071)
    add('ball', greens[i % 4], 0.43 * x, y, 0.43 * z, 0.48, 0.42, 0.465, a, i)
    for (let j = 0; j < 3; j++) {
      const dx = Math.sin(a + j - 1),
        dz = Math.cos(a + j - 1)
      add(
        'ball',
        j % 2 ? gold : 0xffde42,
        0.43 * x + dx * 0.394,
        y - 0.181,
        0.43 * z + dz * 0.394,
        0.089,
        0.117,
        0.089,
        a,
        j,
      )
    }
  }
}

export function buildCafe(kit) {
  const { at, box, add } = kit
  at(10.62, 0, 9.73, 0.38, () => {
    table(kit, blue)
    add('pot', clay, 0, 1.031, 0, 0.107, 0.243, 0.107)
    for (let i = 0; i < 5; i++) {
      const x = 0.133 * Math.sin(i * 2.4),
        z = 0.133 * Math.cos(i * 2.4)
      const y = 1.312 + 0.084 * Math.cos(i * 2.765)
      kit.rod(0x38753d, [0, 1.106, 0], [x, y, z], 0.023)
      add('ball', i % 2 ? 0xff6a71 : 0xe52a5f, x, y, z, 0.081, 0.087, 0.089)
    }
  })
  at(17.42, 0, 12.25, -0.74, () => {
    table(kit, 0x089389)
    umbrella(kit)
  })
  at(10.35, 0, 13.65, 0, () => lemonTree(kit))
  box(clay, 9.24, 0.246, 9.79, 0.484, 0.5, 2.43)
  box(0xef8e53, 9.24, 0.498, 9.79, 0.551, 0.154, 2.5)
  for (let i = 0; i < 8; i++) {
    const z = 8.7 + i * 0.315
    add('ball', i % 2 ? 0x548b31 : 0x427e42, 9.27, 0.668, z, 0.361, 0.432, 0.365, 0, i)
    for (let j = 0; j < 3; j++) {
      const a = (j + i * 3) * 2.4
      add(
        'ball',
        [0xda2661, 0xff5482, 0xff94ad][j],
        9.52,
        0.841 + Math.cos(a) * 0.165,
        z + Math.sin(a) * 0.16,
        0.113,
        0.109,
        0.106,
        i,
        j,
      )
    }
  }
}
