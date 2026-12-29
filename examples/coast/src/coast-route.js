import { harborFloor } from './harbor-floor.js'
import { lighthouseFloor, onGallery } from './lighthouse-route.js'
import { eye } from '../../../sdk/geometry.js'

// The town is open on the east side only at the new stretch of paving.
// Support stepping away from a threshold even if the other game went offline.
export function coastFloor(x, z, open, fromZ) {
  if (x >= -4.54 && x <= 7.55 && z >= 0.94 && z <= 11.06) return 0
  if (x >= 7.5 && x <= 8.8 && z >= 4.55 && z <= 7.45) return 0
  if (Math.abs(x) <= 1.57) {
    if (z >= -0.65 && z < 0.94 && (z >= fromZ || open('garden'))) return 0
    if (z <= 12.65 && z > 11.06 && (z <= fromZ || open('sunset'))) return 0
  }
  return harborFloor(x, z) ?? lighthouseFloor(x, z, false)
}

export function walkCoast(p, { forward, side }, dt, open) {
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw)
  const length = Math.hypot(side, forward)
  const distance = (3.8 * dt) / Math.max(1, length)
  const steps = Math.max(1, Math.ceil((length * distance) / 0.08))
  const dx = ((side * c - forward * s) * distance) / steps
  const dz = ((-forward * c - side * s) * distance) / steps
  let { x, z } = p
  const upstairs = onGallery(p)
  const floor = (u, v) => (upstairs ? lighthouseFloor(u, v, true) : coastFloor(u, v, open, z))
  for (let i = 0; i < steps; i++) {
    if (floor(x + dx, z) !== null) x += dx
    if (floor(x, z + dz) !== null) z += dz
    if (!upstairs && Math.abs(x) < 1.6 && (z <= 0 || z >= 12)) break
  }
  return { ...p, x, y: eye + (floor(x, z) ?? 0), z }
}
