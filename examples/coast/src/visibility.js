import * as T from 'three'

// Even the corner ray can't reach the entrance in less than this
// much camera-space depth. Reject nearby surfaces before rasterizing
// them, especially when the virtual eye is on a wall of the terrace.
export function previewNear(z, fov, aspect) {
  const half = Math.tan((fov * Math.PI) / 360)
  const distance = Math.max(-z, z - 12)
  return Math.max(0.015, distance / Math.hypot(1, half, half * aspect))
}

// The two openings in the village are vertical, centered at x=0 and face
// along Z. Cull a box only when its whole silhouette is inside an opaque
// portal. The opening is convex, so its eight projected corners suffice.
export function behindArch(box, eye, plane) {
  const { min, max } = box
  if (eye.z < plane ? min.z < plane : max.z > plane) return false
  if (Math.abs(plane - eye.z) < 0.001) return false
  for (let i = 0; i < 2; i++) {
    const t = (plane - eye.z) / ((i ? max.z : min.z) - eye.z)
    if (t < 0 || t > 1) return false
    const bottom = eye.y + (min.y - eye.y) * t
    if (bottom < 0.02) return false
    const left = eye.x + (min.x - eye.x) * t
    const right = eye.x + (max.x - eye.x) * t
    const x = Math.max(Math.abs(left), Math.abs(right))
    const cap = Math.max(eye.y + (max.y - eye.y) * t - 3.1, 0)
    if (x * x + cap * cap > 1.78 * 1.78) return false
  }
  return true
}

// The terrace is solid from x=-11..9 and z=-5..15 at y=-0.1.
// Water and scenery under the paving shouldn't consume triangles either.
export function belowTerrace({ min, max }, eye) {
  if (max.y >= -0.11 || eye.y <= 0) return false
  for (let i = 0; i < 2; i++) {
    const t = (-0.1 - eye.y) / ((i ? min.y : max.y) - eye.y)
    if (
      eye.x + (min.x - eye.x) * t < -10.99 ||
      eye.x + (max.x - eye.x) * t > 8.99 ||
      eye.z + (min.z - eye.z) * t < -4.99 ||
      eye.z + (max.z - eye.z) * t > 14.99
    )
      return false
  }
  return true
}

// Baked scenery still needs object-level bounds. Keep its attributes on
// the GPU and update only the visible index ranges, in a single draw.
export function visibility(geometry, ends) {
  const vertices = geometry.attributes.position
  const bounds = [],
    v = new T.Vector3()
  let start = 0
  for (const end of ends) {
    const box = new T.Box3()
    for (let i = start; i < end; i++) box.expandByPoint(v.fromBufferAttribute(vertices, i))
    bounds.push(box)
    start = end
  }
  const indices = new T.BufferAttribute(new Uint32Array(vertices.count), 1).setUsage(T.DynamicDrawUsage)
  for (let i = 0; i < vertices.count; i++) indices.array[i] = i
  geometry.setIndex(indices)
  return (frustum, eye, portal) => {
    let next = 0,
      start = 0
    const out = indices.array
    for (let i = 0; i < bounds.length; i++) {
      const box = bounds[i],
        end = ends[i]
      if (
        frustum.intersectsBox(box) &&
        !belowTerrace(box, eye) &&
        (portal === null || !behindArch(box, eye, portal))
      ) {
        for (let k = start; k < end; k++) out[next++] = k
      }
      start = end
    }
    geometry.setDrawRange(0, next)
    if (next) {
      indices.clearUpdateRanges()
      indices.addUpdateRange(0, next)
      indices.needsUpdate = true
    }
    return next
  }
}

export function viewCuller() {
  const frustum = new T.Frustum()
  const matrix = new T.Matrix4()
  const crop = new T.Matrix4()
  return (camera, portal, filters, bounds, entrance) => {
    camera.updateMatrixWorld()
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    if (bounds) {
      // The renderer keeps the original perspective and canvas. Narrow
      // only the culling frustum, with a margin for motion between frames.
      const l = Math.max(0, bounds[0] - 0.07),
        t = Math.max(0, bounds[1] - 0.07)
      const r = Math.min(1, bounds[2] + 0.07),
        b = Math.min(1, bounds[3] + 0.07)
      const w = r - l,
        h = b - t
      crop.makeScale(1 / w, 1 / h, 1)
      crop.setPosition((1 - l - r) / w, (t + b - 1) / h, 0)
      matrix.premultiply(crop)
    }
    frustum.setFromProjectionMatrix(matrix)
    // Replace the camera near plane with the physical threshold. Objects
    // straddling it still go to the GPU for per-fragment clipping.
    if (entrance) frustum.planes[5].copy(entrance)
    for (const filter of filters) filter(frustum, camera.position, portal)
  }
}
