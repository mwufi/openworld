import * as T from 'three'
import { random, signTexture, sparkle } from './art.js'

// Build in local coordinates, then instance static shapes across the district.
// The kit supplies only IDs and placement. All geometry belongs to this game.
export function models(scene) {
  const staticWorld = new T.Group(),
    roll = random(1156)
  const colors = {
    plum: 0x49285f,
    wood: 0x984f71,
    ink: 0x241b45,
    gold: 0xffcc8a,
    peach: 0xff9a66,
    cream: 0xfff1b8,
    pink: 0xff5794,
  }
  const { ink, plum, wood, cream, peach, gold, pink } = colors
  const shapes = {
    box: new T.BoxGeometry(),
    tube: new T.CylinderGeometry(0.5, 0.5, 1, 12),
    crown: new T.IcosahedronGeometry(0.5, 0),
    gem: new T.OctahedronGeometry(0.5),
  }
  const materials = [new T.MeshLambertMaterial({ flatShading: true }), new T.MeshBasicMaterial()]
  const glowMap = sparkle()
  const records = []
  function add(g, type, x, y, z, w, h, d, color, emit = 0) {
    const o = new T.Object3D()
    o.position.set(x, y, z)
    o.scale.set(w, h, d)
    g.add(o)
    records.push({ o, type, color, emit })
    return o
  }
  const box = (g, ...args) => add(g, 'box', ...args)
  const tube = (g, ...args) => add(g, 'tube', ...args)
  function glow(g, x, y, z, size, color, opacity = 0.48) {
    const m = new T.Sprite(
      new T.SpriteMaterial({
        color,
        map: glowMap,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        opacity,
      }),
    )
    m.position.set(x, y, z)
    m.scale.setScalar(size)
    g.add(m)
  }
  function label(g, x, y, z, w, h, texture, rotation = Math.PI) {
    const m = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ map: texture, transparent: false }),
    )
    m.position.set(x, y, z)
    m.rotation.y = rotation
    g.add(m)
    return m
  }
  function paper(g, x, y, z, color, s = 1) {
    tube(g, x, y, z, 0.32 * s, 0.44 * s, 0.32 * s, color, 1)
    for (const a of [-1, 1]) {
      tube(g, x, y + 0.24 * s * a, z, 0.205 * s, 0.06 * s, 0.205 * s, ink)
      tube(g, x, y + 0.186 * s * a, z, 0.325 * s, 0.018 * s, 0.325 * s, 0xff874c, 1)
    }
    box(g, x, y - 0.34 * s, z, 0.025, 0.22 * s, 0.025, pink, 1)
    glow(g, x, y, z, 1.6 * s, color)
  }
  function tree() {
    const g = new T.Group()
    box(g, 0, 0.19, 0, 1.2, 0.38, 1.2, plum)
    box(g, 0, 0.37, 0, 1.26, 0.1, 1.26, 0xac649c)
    tube(g, 0, 1.14, 0, 0.24, 1.8, 0.24, 0x632e57)
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      const x = Math.sin(a),
        z = Math.cos(a)
      const limb = tube(g, x * 0.29, 1.9, z * 0.29, 0.15, 1.16, 0.15, 0x76345e)
      limb.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(x, 0.94, z).normalize())
      for (let j = 0; j < 3; j++) {
        const leaf = add(
          g,
          'crown',
          x * (0.8 - j * 0.23),
          2.45 + j * 0.38 + roll() * 0.21,
          z * (0.9 - j * 0.23),
          1.52,
          1.19,
          1.52,
          [0xe3488b, 0xff86b6, 0xffb5cc][j],
        )
        leaf.rotation.set(roll(), roll(), roll())
      }
    }
    return g
  }
  function lantern() {
    const g = new T.Group()
    box(g, 0, 0.13, 0, 0.66, 0.26, 0.66, plum)
    box(g, 0, 0.31, 0, 0.51, 0.14, 0.51, wood)
    box(g, 0, 1.04, 0, 0.14, 1.46, 0.14, ink)
    box(g, 0, 1.76, 0, 0.55, 0.12, 0.55, wood)
    box(g, 0, 2.07, 0, 0.45, 0.55, 0.45, cream, 1)
    for (const x of [-0.23, 0.23]) for (const z of [-0.23, 0.23]) box(g, x, 2.07, z, 0.045, 0.56, 0.045, ink)
    box(g, 0, 2.4, 0, 0.7, 0.13, 0.7, ink)
    box(g, 0, 2.49, 0, 0.32, 0.07, 0.32, wood)
    glow(g, 0, 2.07, 0, 2, 0xff9b50, 0.78)
    return g
  }
  const signs = {
    noodles: signTexture('RAMEN', '#ffc48a', 'bowl'),
    tea: signTexture('TEA BAR', '#89fff1', 'tea'),
    arcade: signTexture('ARCADE', '#ff9bdc', 'alien'),
  }
  function shop(tea = false) {
    const g = new T.Group()
    const tint = tea ? 0x2fcbd9 : 0xf75966
    const neon = tea ? 0x72fff7 : 0xff9d67
    box(g, 0, 1.61, 0.01, 3.84, 3.22, 1.82, tea ? 0x274570 : 0x802f50)
    box(g, 0, 0.22, -0.02, 3.9, 0.28, 1.9, ink)
    box(g, 0, 0.37, -0.02, 3.92, 0.05, 1.93, neon, 1)
    box(g, 0, 1.54, -0.905, 3.47, 1.28, 0.04, cream, 1)
    box(g, 0, 0.98, -0.93, 3.94, 0.13, 0.37, 0xe28167)
    box(g, 0, 0.88, -0.93, 3.88, 0.055, 0.3, neon, 1)
    for (let i = 0; i < 10; i++) {
      const x = (i - 4.5) * 0.38
      box(g, x, 2.27, -0.9, 0.383, 0.08, 0.64, i % 2 ? cream : tint, 1).rotation.x = -0.42
      box(g, x, 2.02, -1.185, 0.36, 0.23, 0.07, i % 2 ? cream : tint, 1)
      if (i === 0 || i === 9 || i % 3 === 0) box(g, x, 1.5, -0.965, 0.064, 1, 0.115, ink)
      if (i === 0 || i === 9) continue
      if (tea) {
        tube(g, x, 1.148, -1.069, 0.165, 0.2, 0.165, i % 2 ? 0x55acbb : 0xd1678d)
        tube(g, x, 1.255, -1.069, 0.179, 0.026, 0.179, cream, 1)
        tube(g, x, 1.32, -1.069, 0.02, 0.14, 0.02, pink)
      } else {
        tube(g, x, 1.127, -1.061, 0.235, 0.13, 0.235, 0xb34364)
        tube(g, x, 1.195, -1.061, 0.25, 0.03, 0.25, gold, 1)
        box(g, x + 0.036, 1.29, -1.061, 0.02, 0.22, 0.02, ink).rotation.z = 0.3
      }
    }
    for (const i of [-1, 1]) {
      box(g, i * 1.79, 1.36, -0.94, 0.13, 2.21, 0.135, wood)
      box(g, i * 1.93, 1.69, 0.03, 0.03, 1.41, 1.36, tint, 1)
      for (let j = 0; j < 6; j++) box(g, i * 1.953, 1.69, -0.59 + j * 0.243, 0.04, 1.45, 0.042, ink)
      paper(g, i * 1.61, 1.65, -1.225, tea ? 0x73faff : 0xff6545, 0.86)
    }
    box(g, 0, 2.74, -0.95, 3.28, 0.78, 0.16, ink)
    label(g, 0, 2.74, -1.037, 2.76, 0.73, tea ? signs.tea : signs.noodles)
    box(g, 0, 3.21, 0, 4.18, 0.21, 2.34, ink)
    box(g, 0, 3.34, 0, 4.23, 0.08, 2.38, neon, 1)
    box(g, 0, 3.45, 0, 4.12, 0.15, 2.27, tint)
    for (let i = 0; i < 15; i++)
      tube(g, (i - 7) * 0.278, 3.52, -0.02, 0.12, 2.28, 0.12, tea ? 0x3785b2 : 0xb84666).rotation.x =
        Math.PI / 2
    box(g, 0, 3.68, 0.15, 4.23, 0.23, 0.53, ink)
    box(g, 0, 3.84, 0.15, 4.3, 0.12, 0.57, neon, 1)
    return g
  }
  function arcade() {
    const g = new T.Group()
    box(g, 0, 1.43, 0, 1.63, 2.86, 1.46, plum)
    for (const x of [-0.78, 0.78]) {
      box(g, x, 1.42, -0.02, 0.12, 2.84, 1.6, 0xf85abc, 1)
      box(g, x, 1.37, -0.85, 0.065, 2.5, 0.12, 0xffc8d7, 1)
    }
    box(g, 0, 1.75, -0.77, 1.35, 1.07, 0.06, 0x231940, 1)
    const rows = ['0010100', '0111110', '1101011', '1111111', '0100010']
    rows.forEach((row, i) =>
      [...row].forEach((v, j) => {
        if (v === '1') box(g, (j - 3) * 0.147, 2.04 - i * 0.145, -0.809, 0.14, 0.14, 0.01, 0xa6ffe3, 1)
      }),
    )
    box(g, 0, 1.12, -0.8, 1.54, 0.18, 0.51, 0xb355ba)
    tube(g, 0.48, 1.32, -0.92, 0.052, 0.19, 0.052, ink)
    add(g, 'gem', 0.48, 1.45, -0.92, 0.2, 0.2, 0.2, 0xff5a67, 1)
    for (let i = 0; i < 3; i++)
      tube(g, -0.51 + i * 0.2, 1.24, -0.92, 0.12, 0.08, 0.12, [pink, cream, 0x85f7ea][i], 1)
    label(g, 0, 2.56, -0.76, 1.43, 0.38, signs.arcade)
    box(g, 0, 2.89, 0, 1.75, 0.08, 1.66, pink, 1)
    return g
  }
  function sign(art) {
    if (!art) return
    const stand = new T.Group()
    stand.position.set(3.18, 0, -1.72)
    stand.rotation.y = 0.25
    staticWorld.add(stand)
    box(stand, 0, 2, 0, 0.14, 4, 0.12, ink)
    box(stand, 0, 4.42, 0, 1.48, 1.48, 0.14, pink, 1)
    label(stand, 0, 4.42, 0.09, 1.34, 1.34, art, 0)
  }
  function finish() {
    staticWorld.updateMatrixWorld(true)
    const batches = new Map()
    for (const row of records) {
      const name = row.type + row.emit
      if (!batches.has(name)) batches.set(name, [])
      batches.get(name).push(row)
    }
    for (const rows of batches.values()) {
      const { type, emit } = rows[0]
      const instances = new T.InstancedMesh(shapes[type], materials[emit], rows.length)
      rows.forEach(({ o, color }, i) => {
        instances.setMatrixAt(i, o.matrixWorld)
        instances.setColorAt(i, new T.Color(color))
        o.removeFromParent()
      })
      instances.computeBoundingSphere()
      scene.add(instances)
    }
    scene.add(staticWorld)
    records.length = 0
  }
  return {
    staticWorld,
    box,
    add,
    tube,
    glow,
    paper,
    label,
    sign,
    finish,
    colors,
    factories: { noodles: () => shop(), tea: () => shop(true), arcade, tree, lantern },
  }
}
