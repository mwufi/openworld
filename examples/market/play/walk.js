import { clamp } from '../../../sdk/geometry.js'
import { plan } from '../plan.js'

// Use the same solid cells as the editor, including turned rectangles.
// Check at most four neighbors per step even on a full 64 by 64 layout.
export function colliders(kit, layout) {
  const { columns, rows } = kit
  const sizes = new Map(kit.pieces.map((shape) => [shape.id, shape]))
  const occupied = new Uint8Array(columns * rows)
  for (const { piece, x, z, turn } of layout.items) {
    const { width, depth } = sizes.get(piece)
    const w = turn % 2 ? depth : width
    const d = turn % 2 ? width : depth
    for (let b = z; b < z + d; b++) occupied.fill(1, b * columns + x, b * columns + x + w)
  }
  function solid(x, z) {
    const right = Math.min(columns - 1, Math.floor((x + 1.22) / 2))
    const bottom = Math.min(rows - 1, Math.floor((z + 1.22) / 2))
    for (let b = Math.max(0, Math.floor((z + 0.78) / 2)); b <= bottom; b++)
      for (let a = Math.max(0, Math.floor((x + 0.78) / 2)); a <= right; a++)
        if (occupied[b * columns + a]) return true
    return false
  }
  return { ...plan(kit), solid }
}

export function walk(pose, { forward, side }, dt, bounds, open) {
  const { live, front, rear, start, columns, solid } = bounds
  const { yaw } = pose
  const distance = (dt * 4) / Math.max(1, Math.hypot(forward, side))
  const dx = (side * Math.cos(yaw) - forward * Math.sin(yaw)) * distance
  const dz = (-forward * Math.cos(yaw) - side * Math.sin(yaw)) * distance
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12))
  let { x, z } = pose
  // A saved position can land inside an object after an owner publishes.
  if (solid(x, z)) {
    x = z < 0 && live ? front.x : start.x
    z = z < 0 && live ? 0 : start.z
  }
  for (let i = 0; i < steps; i++) {
    let next = clamp(x + dx / steps, -0.75, columns * 2 - 1.25)
    const approach = z < -1.5 ? front : z > rear.z - 0.5 ? rear : null
    if (live && approach && Math.abs(x - approach.x) < 1.6)
      next = clamp(next, approach.x - 1.55, approach.x + 1.55)
    if (!solid(next, z)) x = next
    const exit = live && Math.abs(x - front.x) < 1.6 && open('rally')
    const entry = live && Math.abs(x - rear.x) < 1.6 && open('station')
    const min = exit ? front.z - 0.45 : live ? front.z + 0.42 : -0.75
    const max = entry ? rear.z + 0.45 : live ? rear.z - 0.42 : rear.z - 1.25
    next = clamp(z + dz / steps, min, max)
    if (!solid(x, next)) z = next
  }
  return { ...pose, x, y: 1.6, z }
}
