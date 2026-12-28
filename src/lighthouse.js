import * as T from 'three'
import { harborKit } from './harbor-kit.js'
import { tower, lift, landing, gallery, bridgeHeight } from './lighthouse-route.js'

const teal = 0x165465,
  dark = 0x203859,
  gold = 0xffb645,
  ivory = 0xfff3ce,
  wood = 0x86462e
const boards = [0xd38851, 0xe5a56c, 0xefaf75, 0xc97e4a, 0xefaf75]
const circle = Math.PI * 2

function walkway({ box, rod, add, bunting }) {
  // Two runs of planks meet at a level corner so the turn has room for a player.
  const slope = Math.atan(landing / 9.25)
  // A dark underlay closes the narrow seams between the boards.
  box(wood, 14, landing / 2 - 0.11, 22.625, 3.59, 0.13, 9.39, -slope)
  box(wood, 10.95, landing - 0.11, 29, 9.72, 0.13, 3.47)
  for (let i = 0; i < 24; i++) {
    const z = 18 + ((i + 0.5) * 9.25) / 24
    box(boards[i % 5], 14, bridgeHeight(z) - 0.085, z, 3.64, 0.17, 0.379, -slope)
  }
  const length = 15.8 - 6.1
  for (let i = 0; i < 25; i++) {
    box(
      boards[(i * 2) % 5],
      6.1 + ((i + 0.5) * length) / 25,
      landing - 0.085,
      29,
      length / 25 - 0.008,
      0.17,
      3.5,
    )
  }
  for (const s of [-1, 1]) {
    rod(wood, [14 + s * 1.42, -0.3, 17.9], [14 + s * 1.42, landing - 0.3, 27.4], 0.36)
    box(wood, 10.95, landing - 0.3, 29 + s * 1.32, 9.9, 0.38, 0.34)
  }

  function post(x, z, h, light) {
    add('pole', wood, x, (h - 3) / 2, z, 0.18, h + 5, 0.18)
    for (const y of [-0.45, 0.18, 0.72, 1]) add('pole', y === 1 ? gold : teal, x, h + y, z, 0.19, 0.075, 0.19)
    add('cone', teal, x, h + 1.16, z, 0.205, 0.26, 0.205)
    if (light) {
      add('pole', dark, x, h + 1.45, z, 0.048, 0.69, 0.048)
      add('pole', gold, x, h + 1.76, z, 0.2, 0.11, 0.2)
      add('pot', 0xfff4a0, x, h + 2.01, z, 0.21, 0.42, 0.21)
      add('cone', teal, x, h + 2.32, z, 0.33, 0.27, 0.33)
      add('ball', gold, x, h + 2.475, z, 0.07, 0.13, 0.07)
    }
  }
  const rail = (a, b) => {
    const high = (p, h) => [p[0], p[1] + h, p[2]]
    for (const h of [0.09, 0.82]) rod(h < 0.4 ? wood : 0xf6c984, high(a, h), high(b, h), 0.115)
    const middle = a.map((v, i) => (v + b[i]) * 0.5)
    rod(0xffe4af, high(a, 0.61), high(middle, 0.37), 0.041)
    rod(0xffe4af, high(middle, 0.37), high(b, 0.61), 0.041)
  }
  for (const s of [-1, 1]) {
    let prev
    const x = 14 + s * 1.68
    for (let i = 0; i <= 4; i++) {
      const z = 18.04 + i * 2.33
      const y = bridgeHeight(z)
      post(x, z, y, i % 2 === 0)
      const point = [x, y, z]
      if (prev) rail(prev, point)
      prev = point
    }
    const z = 29 + s * 1.64
    const end = s === 1 ? 15.68 : 12.32
    const n = s === 1 ? 4 : 3
    prev = null
    for (let i = 0; i <= n; i++) {
      const x = 6.26 + ((end - 6.26) * i) / n
      if (i < n || s === 1) post(x, z, landing, i === 1 || i === n)
      if (prev) rail(prev, [x, landing, z])
      prev = [x, landing, z]
    }
  }
  rail([15.68, landing, 27.36], [15.68, landing, 30.64])
  for (const x of [12.32, 15.68]) {
    add('pole', wood, x, 2.03, 18.04, 0.048, 3.9, 0.048)
    add('gem', gold, x, 4, 18.04, 0.13, 0.25, 0.13)
  }
  bunting([12.32, 3.78, 18.04], [15.68, 3.78, 18.04], 7, 0.42)
}

function island({ box, add, rod, at }) {
  const { x, z } = tower
  add('disk', 0xd38e6d, x, -0.85, z, 4.33, 3.94, 4.33)
  add('disk', ivory, x, 1.17, z, 4.47, 0.21, 4.47)
  add('disk', 0xacbd50, x, 1.29, z, 4.39, 0.11, 4.39)
  add('disk', 0xfbd795, x, 1.32, z, 2.4, 0.1, 2.4)
  add('disk', dark, x, 1.42, z, 1.59, 0.28, 1.59)
  for (let i = 2; i < 23; i++) {
    const a = (i * circle) / 24
    at(x, 1.34, z, -a, () => {
      const w = 0.66 + Math.sin(9 * i) * 0.2
      add('ball', 0xb07c61, 4.31, -3.2, 0, 1.32, w + 1.46, 1.34)
      add('ball', i % 2 ? 0x658e43 : 0x81ad43, 3.64, 0.29, 0, 0.87, w, 0.77)
      for (let j = 0; j < 3; j++)
        add(
          'ball',
          [0xff6e61, 0xffe49a, 0xf44a7e][(i + j) % 3],
          3.7,
          w + 0.19,
          j * 0.255 - 0.22,
          0.15,
          0.16,
          0.125,
        )
    })
  }

  // Corbels carry a gallery with a gap in its rail for the lift.
  add('disk', dark, x, gallery - 0.34, z, 3.53, 0.26, 3.53)
  add('disk', gold, x, gallery - 0.195, z, 3.7, 0.09, 3.7)
  add('disk', 0xffedc5, x, gallery - 0.08, z, 3.69, 0.16, 3.69)
  const rim = (a, h, r = 3.63) => [x + r * Math.cos(a), gallery + h, z + r * Math.sin(a)]
  for (let i = 0; i < 12; i++) {
    const a = (i * circle) / 12
    rod(0x294663, rim(a, -2.69, 1.05), rim(a, -0.39, 3.35), 0.175)
    rod(ivory, rim(a, -1.48, 1.16), rim(a, -0.41, 2.34), 0.16)
  }
  for (let i = 0; i <= 28; i++) {
    const a = 0.36 + ((circle - 0.72) * i) / 28
    const [rx, , rz] = rim(a, 0)
    add('pole', teal, rx, gallery + 0.5, rz, 0.05, 1.03, 0.05)
    add('ball', gold, rx, gallery + 1.05, rz, 0.075, 0.11, 0.075)
    if (i < 28) {
      const b = 0.36 + ((circle - 0.72) * (i + 1)) / 28
      for (const h of [0.23, 0.57, 1]) rod(h === 1 ? gold : teal, rim(a, h), rim(b, h), h === 1 ? 0.1 : 0.045)
    }
  }
  box(0xf1c083, 3.78, gallery - 0.09, z, 0.57, 0.18, 2.54)
  box(teal, 5.08, landing - 0.14, 29, 2.19, 0.24, 2.76)
  box(0xe4b166, 5.08, landing - 0.035, 29, 2.19, 0.077, 2.68)
  for (const s of [-1, 1]) {
    const rz = lift.z + s * 1.36
    for (const rx of [3.98, 6.13]) {
      add('pole', teal, rx, 4.69, rz, 0.13, 12.28, 0.13)
      add('pole', ivory, rx, 9.72, rz, 0.143, 0.49, 0.143)
      add('cone', gold, rx, 10.96, rz, 0.22, 0.43, 0.22)
      for (const y of [landing, gallery]) add('pole', gold, rx, y + 0.16, rz, 0.19, 0.33, 0.19)
    }
    box(teal, lift.x, 10.67, rz, 2.37, 0.19, 0.19)
    box(0xeab24a, lift.x, 10.52, rz, 2.15, 0.085, 0.17)
    for (const y of [landing, gallery]) {
      box(teal, lift.x, y + 0.84, rz, 2.18, 0.09, 0.095)
      box(0xffbc5b, lift.x, y + 0.89, rz, 2.18, 0.065, 0.115)
    }
    box(teal, lift.x + s * 1.07, 10.68, 29, 0.2, 0.19, 2.88)
  }
  // A striped canopy marks the lift from across the water.
  for (let i = 0; i < 7; i++) {
    const x = 4.07 + i * 0.33
    for (const s of [-1, 1])
      box(i % 2 ? ivory : 0xfb6146, x, 10.955, 29 + s * 0.74, 0.34, 0.115, 1.64, s * 0.41)
  }
  box(teal, lift.x, 11.31, 29, 2.42, 0.125, 0.18)
  box(teal, 3.94, landing + 0.52, 29, 0.14, 1.04, 2.76)
  box(gold, 3.94, landing + 1.06, 29, 0.19, 0.105, 2.8)
  box(teal, 6.13, gallery + 0.53, 29, 0.12, 1.05, 2.76)
  box(gold, 6.13, gallery + 1.09, 29, 0.16, 0.09, 2.8)
}

export function buildLighthouse(group) {
  const kit = harborKit(group)
  walkway(kit)
  island(kit)
}

// The moving platform sits just above the two static decks at either stop.
export function makeLift(bake) {
  const car = new T.Group()
  const { box, add } = harborKit(car)
  box(0x134964, 0, -0.083, 0, 2.12, 0.15, 2.6)
  for (let i = -3; i <= 3; i++) box(i % 2 ? 0xbc6940 : 0xda8953, i * 0.29, 0.006, 0, 0.284, 0.04, 2.53)
  for (const [i, c] of [gold, teal, gold].entries())
    add('disk', c, 0, 0.03 + i * 0.005, 0, 0.78 - i * 0.17, 0.008, 0.78 - i * 0.17)
  for (const s of [-1, 1]) {
    box(gold, 0, 0.91, 1.245 * s, 2, 0.08, 0.074)
    for (const x of [-0.88, 0.88]) add('pole', teal, x, 0.44, s * 1.245, 0.041, 0.91, 0.041)
  }
  const deck = bake(car)
  deck.position.set(lift.x, landing, lift.z)
  return deck
}
