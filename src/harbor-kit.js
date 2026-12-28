import * as T from 'three'

// All geometry is baked together with the village and traced in blueprint
// mode. Flatten local frames as we go so each part has its own culling bounds.
export function harborKit(group) {
  const shapes = {
    box: new T.BoxGeometry(),
    pole: new T.CylinderGeometry(1, 1, 1, 8),
    disk: new T.CylinderGeometry(1, 1, 1, 20),
    pot: new T.CylinderGeometry(1, 0.72, 1, 8),
    cone: new T.ConeGeometry(1, 1, 8),
    gem: new T.OctahedronGeometry(1),
    ball: new T.IcosahedronGeometry(1),
  }
  const materials = new Map()
  const up = new T.Vector3(0, 1, 0)
  let frame = new T.Matrix4()
  function at(x, y, z, angle, draw) {
    const parent = frame
    frame = parent.clone().multiply(new T.Matrix4().makeRotationY(angle).setPosition(x, y, z))
    draw()
    frame = parent
  }

  function add(shape, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    if (!materials.has(color)) materials.set(color, new T.MeshLambertMaterial({ color }))
    const part = new T.Mesh(shapes[shape] || shape, materials.get(color))
    part.position.set(x, y, z)
    part.scale.set(w, h, d)
    if (rx instanceof T.Quaternion) part.quaternion.copy(rx)
    else part.rotation.set(rx, ry, rz)
    part.applyMatrix4(frame)
    group.add(part)
  }

  function rod(color, a, b, width) {
    const start = new T.Vector3(...a)
    const axis = new T.Vector3(...b).sub(start)
    const center = start.addScaledVector(axis, 0.5)
    const length = axis.length()
    const rotation = new T.Quaternion().setFromUnitVectors(up, axis.normalize())
    add('box', color, ...center, width, length, width, rotation)
  }

  // Fabric, sails and bunting need to be visible from both sides even
  // though the main landscape uses front faces only.
  function sheet(color, ...corners) {
    const vertices = []
    for (let i = 1; i + 1 < corners.length; i++) {
      const a = corners[0],
        b = corners[i],
        c = corners[i + 1]
      vertices.push(...a, ...b, ...c, ...c, ...b, ...a)
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    geometry.computeVertexNormals()
    add(geometry, color, 0, 0, 0, 1, 1, 1)
  }
  // Short chords keep the rope taut between each of the hanging flags.
  function bunting(a, b, count, dip = 0.42) {
    const paints = [0xf94b41, 0xffca36, 0x12aca1, 0xfff1c9, 0x1782da]
    const point = (t) => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t - 4 * dip * t * (1 - t),
      a[2] + (b[2] - a[2]) * t,
    ]
    for (let i = 0; i < count; i++) {
      const start = point(i / count),
        end = point((i + 1) / count)
      rod(0x845032, start, end, 0.024)
      const along = (s) => start.map((v, j) => v + (end[j] - v) * s)
      const tip = along(0.5)
      tip[0] += 0.061 * Math.sin(i * 2.7)
      tip[1] -= 0.46 + 0.05 * Math.cos(i * 1.2)
      tip[2] += 0.096 * Math.cos(i * 3.8)
      sheet(paints[i % paints.length], along(0.125), along(0.875), tip)
    }
  }
  return { add, at, rod, sheet, bunting, box: (...args) => add('box', ...args) }
}
