import * as T from 'three'

// All geometry is baked together with the village and traced in blueprint
// mode. Flatten local frames as we go so each part has its own culling bounds.
export function harborKit(group) {
  const shapes = {
    box: new T.BoxGeometry(),
    pole: new T.CylinderGeometry(1, 1, 1, 8),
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
  return { add, at, rod, sheet, box: (...args) => add('box', ...args) }
}
