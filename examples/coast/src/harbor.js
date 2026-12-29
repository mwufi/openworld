import { ExtrudeGeometry, Shape } from 'three'
import { buildBoats } from './harbor-boats.js'
import { buildLane } from './harbor-lane.js'
import { buildMarket } from './harbor-market.js'
import { buildCafe } from './harbor-cafe.js'
import { harborKit } from './harbor-kit.js'
import { deck, jetty, pierHeight, quay } from './harbor-floor.js'

const cream = 0xffefc9,
  blue = 0x1c6bc1,
  brass = 0xe69937,
  wood = 0x85412b

function compass({ add, sheet }, x, z, radius, y) {
  for (const [i, color] of [cream, blue, cream].entries()) {
    const size = radius * (1 - i * 0.08)
    add('pole', color, x, y + i * 0.006, z, size, 0.02, size, 0, Math.PI / 8)
  }
  const point = (distance, angle) => [
    x + radius * distance * Math.sin(angle),
    y + 0.025,
    z + radius * distance * Math.cos(angle),
  ]
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * i) / 4
    const tip = point(i % 2 ? 0.54 : 0.74, a)
    for (const side of [-1, 1])
      sheet(side === 1 ? blue : brass, tip, point(0, 0), point(0.24, a + (side * Math.PI) / 8))
  }
  add('pole', brass, x, y + 0.03, z, radius * 0.12, 0.02, radius * 0.12)
}

// Cut a row of vaulted bays into the last metre of the quay. From the
// ramp you can see the water and the curved stonework inside each one.
function seawall({ add, box, at }) {
  const stone = 0xc88d69
  box(stone, 13.4, -2.35, 1, 9.2, 4.6, 28)
  for (const [lo, hi] of [
    [-13, -10.65],
    [2.85, 8.23],
    [13.63, 15],
  ]) {
    box(stone, 18.5, -2.35, (lo + hi) / 2, 1, 4.6, hi - lo)
  }
  box(0xf4c592, 19, -0.429, 1, 0.145, 0.124, 28)

  function vault(radius, depth, border) {
    const profile = new Shape()
    profile.moveTo(-radius, -2.25)
    if (border) profile.absarc(0, 0, radius, Math.PI, 0, true)
    else {
      profile.lineTo(-radius, 2.35)
      profile.lineTo(radius, 2.35)
    }
    profile.lineTo(radius, -2.25)
    profile.lineTo(0.865, -2.25)
    profile.absarc(0, 0, 0.865, 0, Math.PI, false)
    profile.lineTo(-0.865, -2.25)
    profile.closePath()
    return new ExtrudeGeometry(profile, { depth, curveSegments: 5, bevelEnabled: false })
  }
  const bay = vault(1.35, 1, false),
    trim = vault(1.03, 0.041, true)
  for (const z of [-9.3, -6.6, -3.9, -1.2, 1.5, 9.58, 12.28]) {
    at(19, -2.4, z, Math.PI / 2, () => {
      add(bay, stone, 0, 0, -1, 1, 1, 1)
      add(trim, 0xf0b681, 0, 0, 0, 1, 1, 1)
      box(0x244763, 0, -0.42, -1, 2.16, 3.34, 0.062)
      box(0xffd497, 0, 0.944, 0.056, 0.287, 0.348, 0.125)
      for (const side of [-1, 1]) box(0xffd497, side * 0.921, 0, 0.053, 0.316, 0.16, 0.134)
      add('pole', 0x1685af, 0, -1.494, -0.374, 0.985, 0.026, 0.918)
    })
  }
}

function waterfront(kit) {
  const { box } = kit
  seawall(kit)
  box(0xdeae82, 14, -2.35, 16.5, 3.6, 4.6, 3)
  const limestone = [0xf3ce9b, 0xf4d5ae, 0xf6dbb0, 0xffe4be, 0xf9dcac]
  for (let row = 0; row < 20; row++) {
    const count = row % 2 ? 7 : 8
    const width = 10 / count
    for (let i = 0; i < count; i++) {
      const tint = limestone[(row * 3 + i * i + i * row) % limestone.length]
      box(tint, 9 + (i + 0.5) * width, -0.047, row * 1.25 - 9.375, width - 0.018, 0.1, 1.232)
    }
  }
  for (let i = 0; i < 4; i++) box(cream, 14, -0.05, 15.375 + i * 0.75, 3.6, 0.11, 0.737)

  // The compass and glazed tile bands visibly tie the three routes together.
  for (const side of [-1, 1]) {
    for (const [color, offset, width] of [
      [blue, 1.38, 0.088],
      [cream, 1.51, 0.145],
    ]) {
      const d = offset * side
      box(color, 14 + d, 0, -2.66, width, 0.022, 14.28)
      box(color, 14 + d, 0, 12.76, width, 0.022, 10.48)
      box(color, 10.74, 0, 6 + d, 3.48, 0.022, width)
      box(color, 17.24, 0, 6 + d, 3.48, 0.022, width)
    }
    for (const z of [-9, -7, -5, -3, -1, 1, 3, 9, 11, 13, 15, 17])
      box(brass, 14 + side * 1.38, 0.011, z, 0.16, 0.014, 0.16, 0, Math.PI / 4)
  }
  compass(kit, 14, 6, 1.4, 0.01)

  // A low parapet leaves the ships and the water visible from the square.
  for (const [lo, hi] of [
    [-11, 4.12],
    [7.88, 15],
  ]) {
    box(0xe1ab76, 18.8, 0.12, (lo + hi) / 2, 0.4, 0.48, hi - lo)
    box(cream, 18.8, 0.41, (lo + hi) / 2, 0.49, 0.14, hi - lo)
    for (let z = lo + 0.35; z < hi; z += 2.7) {
      box(0xd9a078, 18.9, -1.76, z, 0.48, 4.55, 0.45)
      box(cream, 18.9, 0.55, z, 0.55, 0.11, 0.52)
    }
  }
  for (const [x, width] of [
    [17.36, 3.28],
    [10.86, 2.84],
  ]) {
    box(0xe4b880, x, 0.17, 14.85, width, 0.47, 0.31)
    box(cream, x, 0.45, 14.85, width, 0.13, 0.39)
  }
  for (const side of [-1, 1]) {
    box(0xe4b880, 14 + 1.68 * side, 0.17, 16.5, 0.24, 0.47, 3)
    box(cream, 14 + 1.68 * side, 0.45, 16.5, 0.31, 0.13, 3)
  }
}

function lantern({ add, box }, x, y, z) {
  add('pole', 0x23547a, x, y + 1.27, z, 0.077, 2.54, 0.077)
  for (const h of [0.18, 2.37]) add('pole', brass, x, y + h, z, 0.135, 0.25, 0.135)
  box(0x153d62, x, y + 2.5, z, 0.45, 0.1, 0.45)
  box(0xffda6e, x, y + 2.79, z, 0.33, 0.5, 0.33)
  for (const i of [-1, 1])
    for (const j of [-1, 1]) box(0x23547a, x + i * 0.17, y + 2.8, z + j * 0.17, 0.034, 0.52, 0.034)
  add('cone', 0x23547a, x, y + 3.19, z, 0.395, 0.32, 0.395)
  add('ball', brass, x, y + 3.4, z, 0.07, 0.1, 0.07)
}

function pier(kit) {
  const { add, box, rod } = kit
  const slope = Math.atan2(deck, jetty - quay)
  const boards = [0xd48956, 0xd89661, 0xe5a774, 0xd99858, 0xe9ae77]
  for (const [a, b, width, n] of [
    [quay, jetty, 3.5, 25],
    [jetty, 32.3, 3.5, 21],
    [32.3, 36.8, 6.8, 15],
  ]) {
    const length = Math.hypot(b - a, pierHeight(b) - pierHeight(a))
    const angle = a === quay ? slope : 0
    const middle = (a + b) / 2
    box(wood, middle, pierHeight(middle) - 0.21, 6, length, 0.3, width - 0.07, 0, 0, angle)
    for (let i = 0; i < n; i++) {
      const x = a + ((i + 0.5) * (b - a)) / n
      box(
        boards[(3 * i + n) % boards.length],
        x,
        pierHeight(x) - 0.05,
        6,
        length / n - 0.018,
        0.11,
        width,
        0,
        0,
        angle,
      )
    }
  }
  const post = (x, z) => {
    const top = pierHeight(x) + 0.89
    add('pole', wood, x, (top - 4.15) / 2, z, 0.115, top + 4.15, 0.115)
    for (const [off, c] of [
      [0.04, cream],
      [0.15, blue],
      [0.25, cream],
    ])
      add('pole', c, x, top - off, z, 0.125, 0.105, 0.125)
  }
  for (const z of [4.34, 7.66]) {
    for (const x of [quay, 21.33, 23.67, jetty, 28.1, 30.2, 32.3]) post(x, z)
    for (const [a, b] of [
      [quay, jetty],
      [jetty, 32.3],
    ]) {
      for (const h of [0.08, 0.69])
        rod(h < 0.2 ? wood : 0xffcb84, [a, pierHeight(a) + h, z], [b, pierHeight(b) + h, z], 0.1)
    }
  }
  for (const z of [2.74, 9.26]) {
    for (const x of [32.46, 34.6, 36.66]) post(x, z)
    rod(wood, [32.46, deck + 0.12, z], [36.66, deck + 0.12, z], 0.13)
    lantern(kit, 32.46, deck + 0.88, z)
  }
  for (const z of [4.34, 7.66]) lantern(kit, quay, 0.86, z)
  for (const z of [4.2, 7.8]) post(36.66, z)
  kit.bunting([quay, 3.32, 4.34], [quay, 3.32, 7.66], 6, 0.29)
  kit.bunting([32.46, 0.96, 2.74], [32.46, 0.96, 9.26], 11, 0.37)
  compass(kit, 35, 6, 1.12, deck + 0.014)
}

export function buildHarbor(group) {
  const kit = harborKit(group)
  waterfront(kit)
  pier(kit)
  buildBoats(kit)
  buildLane(kit)
  buildMarket(kit)
  buildCafe(kit)
}
