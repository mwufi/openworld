import { clamp, height, local, spring, width, world } from '../sdk/geometry.js'

const contour = [[width / 2, 0]]
for (let i = 0; i <= 48; i++) {
  const a = (i * Math.PI) / 48
  contour.push([(width / 2) * Math.cos(a), spring + (width / 2) * Math.sin(a)])
}
contour.push([-width / 2, 0])
const planes = [(p) => p.w - 0.00001, (p) => p.w + p.x, (p) => p.w - p.x, (p) => p.w + p.y, (p) => p.w - p.y]

// The compositor only needs a camera pose and aspect ratio. No engine,
// depth buffer, texture sharing or cross-origin pixel reads are involved.
export function project(pose, aspect) {
  const sy = Math.sin(pose.yaw),
    cy = Math.cos(pose.yaw)
  const sp = Math.sin(pose.pitch),
    cp = Math.cos(pose.pitch)
  const f = 1 / Math.tan((pose.fov * Math.PI) / 360)
  return (point) => {
    const dx = point.x - pose.x,
      dy = point.y - pose.y,
      dz = point.z - pose.z
    const z = sy * dx + cy * dz
    return { x: ((cy * dx - sy * dz) * f) / aspect, y: (dy * cp + z * sp) * f, w: sp * dy - cp * z }
  }
}
// A preview camera stands outside the entrance, often behind a wall. The
// nearest corner of the opening is a safe near plane. Anything closer can
// block the view but can never be seen through the door.
export function nearPlane(pose, door) {
  const map = project(pose, 1)
  const depths = [-1, 1].flatMap((side) =>
    [0, height].map((y) => map(world({ x: (side * width) / 2, y, z: 0 }, door)).w),
  )
  return Math.max(0.05, Math.min(...depths))
}
export function aperture(pose, door, aspect, bounds) {
  const depth = local(pose, door).z
  if (depth < -0.0001) return null
  const map = project(pose, aspect)
  const z = Math.min(0, depth - 0.0001)
  let points = contour.map(([x, y]) => map(world({ x, y, z }, door)))
  // Clip before dividing by depth to handle a sideways look at the seam.
  for (const plane of planes) {
    const polygon = []
    let a = points.at(-1)
    for (const b of points) {
      const d = plane(a),
        e = plane(b)
      if (d < 0 !== e < 0) {
        const t = d / (d - e)
        polygon.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t })
      }
      if (e >= 0) polygon.push(b)
      a = b
    }
    if (polygon.length < 3) return null
    points = polygon
  }
  // After clipping, a convex opening that contains all four corners
  // completely hides the active renderer. It needs no per-pixel CSS mask.
  let corners = 0,
    left = 1,
    top = 1,
    right = 0,
    bottom = 0
  for (const { x, y, w } of points) {
    const u = 0.5 + x / (2 * w),
      v = 0.5 - y / (2 * w)
    left = Math.min(left, u)
    right = Math.max(right, u)
    top = Math.min(top, v)
    bottom = Math.max(bottom, v)
    if (Math.abs(x / w) > 0.999999 && Math.abs(y / w) > 0.999999)
      corners |= 1 << ((x > 0 ? 1 : 0) + (y > 0 ? 2 : 0))
  }
  if (corners === 15) return 'inset(0)'
  if (bounds) bounds.push(Math.max(0, left), Math.max(0, top), Math.min(1, right), Math.min(1, bottom))
  const pct = (v) => clamp(v, 0, 100).toFixed(3) + '%'
  return (
    'polygon(' +
    points.map((p) => pct(50 + (50 * p.x) / p.w) + ' ' + pct(50 - (50 * p.y) / p.w)).join(',') +
    ')'
  )
}

// A static camera may still look into a moving world. Keep drawing the
// preview, but reuse its mask until the camera or door layout changes.
export function portalViews() {
  let previous, layout, ratio, views
  return (pose, gates, aspect) => {
    if (
      layout === gates &&
      aspect === ratio &&
      previous &&
      previous.x === pose.x &&
      previous.y === pose.y &&
      previous.z === pose.z &&
      previous.yaw === pose.yaw &&
      previous.pitch === pose.pitch &&
      previous.fov === pose.fov
    )
      return views
    layout = gates
    ratio = aspect
    previous = { ...pose }
    views = []
    for (const d of gates) {
      if (!d.href) continue
      const p = local(pose, d)
      const distance = Math.hypot(p.x, p.y - 1.6, p.z)
      if (distance >= 28) continue
      const bounds = []
      const clip = aperture(pose, d, aspect, bounds)
      if (clip || distance < 3) views.push({ d, distance, clip, bounds: bounds.length ? bounds : null })
    }
    return views.sort((a, b) => a.distance - b.distance)
  }
}
