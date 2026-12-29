import { Matrix4, Vector4 } from 'three'

const clamp = (v, a, b) => Math.max(a, Math.min(v, b))
const opening = [[1.8, 0]]
for (let i = 0; i <= 64; i++) {
  const a = (i * Math.PI) / 64
  opening.push([1.8 * Math.cos(a), 3.1 + 1.8 * Math.sin(a)])
}
opening.push([-1.8, 0])

// Project the aperture in homogeneous clip space. Clipping *before* perspective
// division keeps the polygon finite when looking sideways across the threshold.
const planes = [(p) => p.w - 0.00001, (p) => p.w + p.x, (p) => p.w - p.x, (p) => p.w + p.y, (p) => p.w - p.y]
export function aperture(camera) {
  // At exactly z=0 a planar projection would collapse into a line. Pick
  // the limiting view from the side that currently owns movement.
  const offset =
    Math.abs(camera.position.z) < 0.0001 ? camera.position.z - (camera.position.z < 0 ? -0.0001 : 0.0001) : 0
  const vp = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  let points = opening.map(([x, y]) => new Vector4(x, y, offset, 1).applyMatrix4(vp))
  for (const plane of planes) {
    if (points.length < 3) return null
    const clipped = []
    let a = points.at(-1)
    for (const b of points) {
      const d = plane(a),
        e = plane(b)
      if (d < 0 !== e < 0) clipped.push(a.clone().lerp(b, d / (d - e)))
      if (e >= 0) clipped.push(b)
      a = b
    }
    points = clipped
  }
  if (points.length < 3) return null
  return (
    'polygon(' +
    points
      .map(
        (p) =>
          clamp(50 + (50 * p.x) / p.w, 0, 100).toFixed(4) +
          '% ' +
          clamp(50 - (50 * p.y) / p.w, 0, 100).toFixed(4) +
          '%',
      )
      .join(',') +
    ')'
  )
}
export function walk(frame, ready) {
  // Only the street gets a vote outside. A closed or loading portal is solid.
  const x = clamp(frame.x + frame.dx, -4.54, 7.55)
  const z = clamp(frame.z + frame.dz, -0.4, 12.94)
  if (z < 0.94 && (Math.abs(x) > 1.57 || !ready)) {
    if (frame.z < 0.93) {
      frame.x = clamp(x, -1.57, 1.57)
      frame.z = z
    } else {
      frame.x = x
      frame.z = 0.94
    }
  } else {
    frame.x = x
    frame.z = z
  }
  frame.y = 1.6
}

export function spawn() {
  return {
    x: 0,
    y: 1.6,
    z: 8,
    yaw: 0,
    pitch: 0.085,
    dx: 0,
    dy: 0,
    dz: 0,
    fov: 62,
    inside: false,
    hasStar: false,
  }
}
