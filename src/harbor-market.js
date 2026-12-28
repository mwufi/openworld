const coral = 0xf75638,
  teal = 0x0b9b95,
  brass = 0xfdb93c,
  cream = 0xfff4d6,
  deep = 0x184064,
  wood = 0xab5931,
  cedar = 0x85442b,
  pine = 0xe29a55

function awning({ sheet, box, rod }, width, color) {
  const stripe = width / 9
  for (let i = 0; i < 9; i++) {
    const x = (i - 4.5) * stripe,
      d = x + stripe
    const paint = i % 2 ? cream : color
    for (const s of [-1, 1]) {
      const z = s * 1.28
      sheet(paint, [x, 3.33, 0], [d, 3.33, 0], [d, 2.625, z], [x, 2.625, z])
      sheet(
        paint,
        [x, 2.625, z],
        [d, 2.625, z],
        [d, 2.46, z],
        [d - 0.094, 2.371, z],
        [x + 0.094, 2.371, z],
        [x, 2.46, z],
      )
    }
  }
  box(cedar, 0, 3.29, 0, width + 0.14, 0.084, 0.131)
  for (const side of [-1, 1]) {
    const x = (width / 2 - 0.23) * side
    for (const z of [0.92, -0.92]) {
      box(wood, x, 1.393, z, 0.122, 2.79, 0.122)
      rod(cedar, [x, 2.13, z], [x - side * 0.53, 2.73, z], 0.075)
      rod(cedar, [x, 2.74, z], [x, 3.27, 0], 0.1)
    }
    box(wood, 0, 2.714, side * 0.92, width - 0.3, 0.11, 0.12)
  }
}

function counter({ box }, color) {
  box(cedar, 0, 0.48, 0.53, 3.67, 1, 1.04)
  for (let i = -7; i <= 7; i++) box(i % 2 ? 0xcd793e : pine, i * 0.24, 0.51, 1.066, 0.218, 0.895, 0.073)
  for (const h of [0.15, 0.85]) box(color, 0, h, 1.119, 3.68, 0.114, 0.082)
  box(pine, 0, 0.995, 0.52, 3.92, 0.113, 1.33)
  for (const x of [-1.178, 0, 1.178]) {
    box(wood, x, 1.114, 0.608, 1.113, 0.122, 0.983)
    for (const z of [0.152, 1.112]) box(pine, x, 1.14, z, 1.146, 0.185, 0.054)
    for (const side of [-1, 1]) box(pine, x + side * 0.534, 1.17, 0.643, 0.055, 0.233, 0.92)
  }
  // Slatted packing crates against the back edge of the stall.
  for (const x of [-1.24, 0, 1.24]) {
    box(wood, x, 0.37, -0.526, 0.96, 0.75, 0.66)
    for (const y of [0.16, 0.39, 0.62]) box(pine, x, y, -0.146, 1.01, 0.16, 0.09)
  }
}

function fish({ add, sheet }, x, y, z, length, color) {
  const p = (a, b) => [x + length * a, y + length * b, z]
  add('ball', color, x + 0.066 * length, y, z, length * 0.423, length * 0.159, length * 0.151)
  sheet(color, p(-0.49, -0.166), p(-0.19, 0), p(-0.49, 0.166))
  sheet(color, p(-0.18, 0.09), p(-0.07, 0.226), p(0.11, 0.11))
  add(
    'ball',
    cream,
    x + length * 0.292,
    y + length * 0.025,
    z + length * 0.112,
    length * 0.055,
    length * 0.055,
    length * 0.04,
  )
  add(
    'ball',
    deep,
    x + length * 0.302,
    y + length * 0.026,
    z + length * 0.135,
    length * 0.034,
    length * 0.034,
    length * 0.025,
  )
}

function catchOfTheDay(kit) {
  const { box, rod } = kit
  box(deep, 0, 2.135, 1.14, 1.49, 0.491, 0.084)
  for (const x of [-0.576, 0.576]) rod(brass, [x, 2.36, 1.14], [x, 2.73, 0.92], 0.027)
  fish(kit, 0, 2.119, 1.193, 1.036, cream)
  for (const [x, top] of [
    [-1.178, 0x5facda],
    [0, 0xff774f],
    [1.178, 0x3e89a9],
  ]) {
    for (const z of [0.437, 0.86]) fish(kit, x, 1.318, z, 0.883, 0x8cbbc6)
    fish(kit, x, 1.534, 0.65, 0.91, top)
  }
}

function fruit(kit) {
  const { add, rod, box } = kit
  for (const [x, color] of [
    [-1.178, 0xff9622],
    [0, 0xffd840],
    [1.178, 0xed393e],
  ]) {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        add('ball', color, x + i * 0.315, 1.274, 0.625 + j * 0.28, 0.17, 0.165, 0.165, 0.1, i + j)
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        add('ball', color, x + i * 0.143, 1.476, 0.6 + j * 0.155, 0.175, 0.161, 0.166)
        add('gem', 0x468339, x + i * 0.096, 1.626, 0.61 + j * 0.15, 0.121, 0.054, 0.061, 0, j, -i * 0.37)
      }
  }
  // Suspended brass bowls on either end of a balance.
  rod(cedar, [0, 2.391, 1.17], [0, 2.82, 0.92], 0.058)
  box(brass, 0, 2.369, 1.17, 1.774, 0.066, 0.079)
  for (const x of [-0.752, 0.752]) {
    for (const side of [-1, 1]) rod(brass, [x, 2.385, 1.17], [x + side * 0.219, 1.99, 1.17], 0.026)
    add('pot', brass, x, 1.93, 1.17, 0.261, 0.125, 0.261)
  }
}

export function buildMarket(kit) {
  const { at, box, bunting } = kit
  for (const [z, width, color, stock] of [
    [-5.15, 4.41, coral, fruit],
    [1.4, 4.04, teal, catchOfTheDay],
  ]) {
    at(17.51, 0, z, -Math.PI / 2, () => {
      counter(kit, color)
      awning(kit, width, color)
      stock(kit)
    })
    const end = z + width / 2 - 0.23
    box(cedar, 18.43, 3.49, end, 0.113, 1.49, 0.113)
    bunting([11.26, 4.08, end], [18.43, 4.19, end], 11, 0.575)
  }
}
