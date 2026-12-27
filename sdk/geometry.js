// A door faces OUT of the current world. Its local +Z side is walkable.
// The default opening matches the original Doorway arch in metres.
export const width = 3.6
export const spring = 3.1
export const height = spring + width / 2
export const eye = 1.6
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
export const wrap = (radians) => Math.atan2(Math.sin(radians), Math.cos(radians))

export function validPose(p) {
  return (
    !!p &&
    [p.x, p.y, p.z, p.yaw, p.pitch, p.fov].every(Number.isFinite) &&
    Math.abs(p.pitch) <= Math.PI / 2 &&
    p.fov >= 20 &&
    p.fov <= 135 &&
    Math.hypot(p.x, p.y, p.z) < 10000
  )
}
export function local(point, door) {
  const x = point.x - door.x,
    z = point.z - door.z,
    c = Math.cos(door.yaw),
    s = Math.sin(door.yaw)
  return { x: x * c - z * s, y: point.y - door.y, z: x * s + z * c }
}
export function world(point, door) {
  const c = Math.cos(door.yaw),
    s = Math.sin(door.yaw)
  return { x: door.x + point.x * c + point.z * s, y: door.y + point.y, z: door.z - point.x * s + point.z * c }
}
export function through(pose, from, to) {
  const p = local(pose, from)
  return {
    ...world({ x: -p.x, y: p.y, z: -p.z }, to),
    yaw: wrap(pose.yaw - from.yaw + Math.PI + to.yaw),
    pitch: pose.pitch,
    fov: pose.fov,
  }
}
export function fits(point) {
  return Math.abs(point.x) <= 1.6 && Math.abs(point.y - eye) <= 0.1
}
export function atExit(pose, door) {
  if (!validPose(pose)) return false
  const p = local(pose, door)
  return p.z <= 0.001 && p.z >= -0.65 && fits(p)
}
export function arrive(pose, from, to) {
  const p = local(pose, from)
  return { ...through(pose, from, to), ...world({ x: -p.x, y: eye, z: Math.max(0.04, -p.z) }, to) }
}
export function entrance(door, fov) {
  return { ...world({ x: 0, y: eye, z: 1.1 }, door), yaw: wrap(door.yaw + Math.PI), pitch: 0, fov }
}
