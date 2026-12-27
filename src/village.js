import * as THREE from 'three'

// The village is static. Leave each primitive opaque and untextured so the
// coast can batch the whole hillside into its vertex-coloured geometry.
export function buildVillage(group) {
  const white = 0xfff5df,
    trim = 0xfff9ed,
    ochre = 0xdba87c
  const blue = 0x3176db,
    marine = 0x2053ab,
    glass = 0x194373
  const wood = 0xad5936,
    darkWood = 0x7e422b
  const leaves = [0x387955, 0x427e42, 0x7b9b30, 0x54983f]
  const blossoms = [0xd92768, 0xfc4778, 0xfe7199, 0xe32878, 0xff8c9d]
  const tile = [0xd96c43, 0xea8754, 0xe77852, 0xed925e]

  let seed = 137
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const pick = (list) => list[Math.floor(rand() * list.length)]

  const materials = new Map()
  const cube = new THREE.BoxGeometry()
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 12)
  const pot = new THREE.CylinderGeometry(1, 0.65, 1, 10)
  const flower = new THREE.IcosahedronGeometry(1)
  const leaf = new THREE.OctahedronGeometry(1)
  let frame = new THREE.Matrix4()

  // Draw all the details on a facade in local coordinates facing +Z.
  function at(x, y, z, yaw, draw) {
    const parent = frame
    frame = parent.clone().multiply(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z))
    draw()
    frame = parent
  }

  function add(geometry, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    if (!materials.has(color)) materials.set(color, new THREE.MeshLambertMaterial({ color }))
    const mesh = new THREE.Mesh(geometry, materials.get(color))
    mesh.position.set(x, y, z)
    mesh.scale.set(w, h, d)
    mesh.rotation.set(rx, ry, rz)
    mesh.applyMatrix4(frame)
    group.add(mesh)
  }

  const box = (...args) => add(cube, ...args)
  function sprig(x, y, z, size, petals = true) {
    add(flower, pick(leaves), x, y, z, size * 1.2, size * 0.82, size, 0, rand(), rand())
    if (!petals) return
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4
      const r = size * (0.3 + 0.4 * rand())
      add(
        flower,
        pick(blossoms),
        x + size * Math.cos(a),
        y + size * Math.sin(a) * 0.78,
        z + size * (0.1 + rand() * 0.7),
        r,
        r * 0.85,
        r,
        rand(),
        rand(),
        rand(),
      )
    }
  }

  function potPlant(x, y, z, r) {
    add(pot, 0xc76345, x, y + 0.8 * r, z, r, 1.6 * r, r)
    add(cylinder, 0xed8f56, x, y + 1.41 * r, z, r * 1.08, r * 0.32, r * 1.08)
    add(cylinder, darkWood, x, y + 1.58 * r, z, r * 0.87, 0.03, r * 0.87)
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4
      const dx = Math.sin(a),
        dz = Math.cos(a)
      const t = i / 14
      add(
        leaf,
        pick(leaves),
        x + dx * r * t,
        y + (3 - t * 1.37) * r,
        z + dz * r * t,
        r * 0.37,
        r * (1.9 - t),
        r * 0.24,
        1.5 * t,
        a,
      )
    }
  }

  function shutteredWindow(x, y, planter = false) {
    box(trim, x, y, 0.027, 0.89, 1.32, 0.09)
    box(marine, x, y, 0.08, 0.8, 1.23, 0.06)
    box(glass, x, y, 0.12, 0.66, 1.1, 0.035)
    box(blue, x, y, 0.15, 0.045, 1.13, 0.04)
    box(blue, x, y, 0.15, 0.68, 0.043, 0.04)
    for (const side of [-1, 1]) {
      const sx = x + 0.635 * side
      box(marine, sx, y, 0.075, 0.39, 1.23, 0.085)
      for (const edge of [-1, 1]) box(blue, sx + edge * 0.17, y, 0.12, 0.05, 1.23, 0.06)
      for (let row = 0; row < 10; row++) {
        box(blue, sx, y + 0.11 * row - 0.495, 0.132, 0.31, 0.095, 0.044, -0.24)
      }
    }
    box(ochre, x, y - 0.68, 0.07, 1.01, 0.08, 0.22)
    box(trim, x, y - 0.63, 0.09, 1.06, 0.085, 0.28)
    if (planter) {
      box(wood, x, y - 0.55, 0.22, 0.89, 0.19, 0.21)
      for (let i = 0; i < 6; i++) sprig(x - 0.4 + 0.16 * i, y - 0.4, 0.23, 0.115)
    }
  }

  function entrance(x) {
    box(trim, x, 1.11, 0.04, 1.2, 2.22, 0.14)
    box(marine, x, 1.07, 0.13, 1.04, 2.14, 0.07)
    for (let i = 0; i < 8; i++) box(blue, x - 0.392 + 0.112 * i, 1.04, 0.172, 0.104, 1.96, 0.04)
    for (const y of [0.24, 0.98, 1.88]) box(marine, x, y, 0.19, 0.93, 0.075, 0.05)
    add(flower, 0xffcb55, x + 0.32, 1.07, 0.235, 0.055, 0.055, 0.06)
    box(ochre, x, 0.07, 0.27, 1.32, 0.14, 0.56)
    box(trim, x, 0.14, 0.27, 1.37, 0.065, 0.6)
  }

  // Tiles run in courses from the ridge to each eave.
  function roof(w, d, y) {
    const rise = 0.74
    const angle = Math.atan2(rise, w / 2)
    const len = Math.hypot(rise, w / 2)
    const n = Math.ceil(d / 0.18)
    const gable = new THREE.Shape()
    gable.moveTo(-w / 2, 0)
    gable.lineTo(w / 2, 0)
    gable.lineTo(0, rise)
    gable.closePath()
    const prism = new THREE.ExtrudeGeometry(gable, { depth: d, bevelEnabled: false })
    add(prism, white, 0, y, -d / 2, 1, 1, 1)
    for (const side of [-1, 1]) {
      const x = (side * w) / 4
      const a = -side * angle
      box(wood, x, y + rise / 2, 0, len + 0.25, 0.1, d + 0.3, 0, 0, a)
      for (let i = 0; i < n + 2; i++) {
        const z = ((i - (n + 1) * 0.5) * d) / n
        add(cylinder, pick(tile), x, y + rise / 2 + 0.085, z, 0.105, len + 0.26, 0.105, 0, 0, Math.PI / 2 + a)
      }
    }
    add(cylinder, 0xef9468, 0, y + rise + 0.12, 0, 0.135, d + 0.48, 0.135, Math.PI / 2)
  }

  const right = Math.PI / 2
  at(-8.35, 0, -3.57, 0, () => {
    box(white, 0, 1.98, 0, 3.62, 4.04, 2.8)
    box(trim, 0, 4, 0, 3.8, 0.18, 2.96)
    box(white, 0, 4.14, 0, 3.63, 0.18, 2.8)
    add(new THREE.CylinderGeometry(1, 1, 1, 24), white, 0, 4.88, 0, 1.24, 1.53, 1.24)
    for (let i = 0; i < 12; i++) {
      at(0, 0, 0, (i * Math.PI) / 6, () => {
        for (const [color, r, z] of [
          [trim, 0.22, 1.23],
          [marine, 0.16, 1.26],
          [glass, 0.118, 1.29],
        ]) {
          box(color, 0, 4.81, z, 2 * r, 0.71, 0.054)
          add(cylinder, color, 0, 5.165, z, r, 0.055, r, Math.PI / 2)
        }
        box(trim, 0, 4.45, 1.27, 0.48, 0.065, 0.15)
      })
    }
    add(new THREE.CylinderGeometry(1, 1, 1, 24), trim, 0, 5.57, 0, 1.34, 0.15, 1.34)
    const dome = new THREE.SphereGeometry(1, 24, 9, 0, 2 * Math.PI, 0, Math.PI / 2)
    add(dome, 0x2675d7, 0, 5.66, 0, 1.31, 1.38, 1.31)
    add(new THREE.CylinderGeometry(1, 1, 1, 24), marine, 0, 5.69, 0, 1.335, 0.12, 1.335)
    add(cylinder, 0xffdb95, 0, 7.06, 0, 0.135, 0.134, 0.135)
    add(flower, 0xffca58, 0, 7.22, 0, 0.12, 0.14, 0.12)
    add(pot, 0xf3ad4d, 0, 7.36, 0, 0.016, 0.3, 0.016)
  })

  // A flat-roofed annex beyond the lane.
  at(-6.07, 0, -3.58, 0, () => {
    box(white, 0, 1.54, 0, 1.76, 3.16, 2.63)
    box(trim, 0, 3.16, 0, 1.92, 0.18, 2.8)
    box(white, 0, 3.34, 0, 1.76, 0.23, 2.63)
    at(0.88, 0, 0, right, () => shutteredWindow(0, 1.9, true))
    at(0, 0, 1.32, 0, () => shutteredWindow(0, 1.95))
    potPlant(0.51, 3.45, 1, 0.21)
  })

  // The low house and its shaded veranda face the arch.
  at(-8.18, 0, -0.46, right, () => {
    box(white, 0, 1.35, 0, 3.22, 2.78, 3.15)
    box(trim, 0, 2.71, 0, 3.33, 0.16, 3.27)
    roof(3.22, 3.15, 2.74)
    at(-1.61, 0, 0, -right, () => shutteredWindow(0.32, 1.58, true))
    at(0, 0, 1.59, 0, () => {
      entrance(0.66)
      shutteredWindow(-0.72, 1.56)
      for (const x of [-1.41, 1.41]) {
        box(wood, x, 1.23, 1.03, 0.13, 2.46, 0.13)
        box(trim, x, 0.18, 1.03, 0.25, 0.36, 0.25)
        box(darkWood, x * 0.88, 2.2, 1.03, 0.09, 0.62, 0.1, 0, 0, -Math.sign(x) * 0.74)
      }
      box(wood, 0, 2.38, 1.03, 3.29, 0.15, 0.14)
      for (let i = 0; i < 12; i++) box(wood, -1.54 + i * 0.28, 2.51, 0.66, 0.094, 0.12, 1.4)
      potPlant(-0.71, 0, 0.59, 0.32)
      potPlant(1.48, 0, 0.56, 0.21)
      for (let i = 0; i < 15; i++) {
        const x = -1.39 + 0.104 * Math.sin(i * 0.9)
        const y = 0.25 + 0.165 * i
        box(darkWood, x, y, 1.12, 0.06, 0.23, 0.05, 0, 0, -0.51 * Math.cos(i * 0.9))
        if (i > 3) sprig(x, y, 1.15, 0.12 + rand() * 0.14)
      }
      for (let i = 0; i < 28; i++) {
        const x = -1.56 + i * 0.111
        const y = 2.6 + 0.13 * Math.sin(x * 4) + rand() * 0.12
        sprig(x, y, 1.05 + rand() * 0.23, 0.13 + rand() * 0.18)
        if (i % 2 === 0) sprig(x, 2.58, 0.44, 0.28, false)
      }
      for (const x of [-1.15, -0.63, 0.81, 1.26]) {
        for (let i = 0; i < 5; i++) sprig(x + rand() * 0.09, 2.45 - i * 0.107, 1.31, 0.16 - i * 0.021)
      }
    })
  })

  at(-9.08, 0, 2.52, right, () => {
    box(white, 0, 1.91, 0, 2.78, 3.9, 3.2)
    box(trim, 0, 3.87, 0, 2.9, 0.21, 3.38)
    box(white, 0, 4.13, 0, 2.78, 0.32, 3.2)
    at(0, 0, 1.6, 0, () => {
      shutteredWindow(0, 2.98, true)
      entrance(0)
      potPlant(-1, 0, 0.41, 0.33)
    })
  })

  at(-7.53, 0, 10.1, right, () => {
    box(white, 0, 1.44, 0, 3.28, 2.96, 3.45)
    roof(3.28, 3.45, 2.92)
    at(0, 0, 1.73, 0, () => {
      entrance(-0.62)
      shutteredWindow(0.73, 1.72, true)
      potPlant(1.24, 0, 0.53, 0.29)
    })
    at(1.64, 0, 0, right, () => shutteredWindow(0.26, 1.53, true))
    at(-1.64, 0, 0, -right, () => shutteredWindow(0, 1.58))
    box(white, -0.61, 3.62, -0.85, 0.42, 1.14, 0.42)
    box(ochre, -0.61, 4.18, -0.85, 0.53, 0.11, 0.53)
  })
}
