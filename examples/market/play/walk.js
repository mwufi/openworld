import { clamp } from '../../../sdk/geometry.js'

export function colliders(kit, layout) {
  const sizes = new Map(kit.pieces.map((shape) => [shape.id, shape]))
  return layout.items.map(({ piece, x, z, turn }) => {
    const { width, depth } = sizes.get(piece)
    const w = turn % 2 ? depth : width,
      d = turn % 2 ? width : depth
    return { x0: x * 2 - 1, z0: z * 2 - 1, x1: (x + w) * 2 - 1, z1: (z + d) * 2 - 1 }
  })
}

export function walk(pose, { forward, side }, dt, blocks, open) {
  const { yaw } = pose
  const distance = (dt * 4) / Math.max(1, Math.hypot(forward, side))
  const dx = (side * Math.cos(yaw) - forward * Math.sin(yaw)) * distance
  const dz = (-forward * Math.cos(yaw) - side * Math.sin(yaw)) * distance
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12))
  let { x, z } = pose
  const solid = (x, z) =>
    blocks.some((b) => x > b.x0 - 0.22 && x < b.x1 + 0.22 && z > b.z0 - 0.22 && z < b.z1 + 0.22)
  // History can restore a pose from an earlier release. A newly placed
  // stall must never trap the player. Both entrance cells are reserved.
  if (solid(x, z)) {
    x = 6
    z = z < 0 ? 0 : 10.6
  }
  for (let i = 0; i < steps; i++) {
    let next = clamp(x + dx / steps, -0.75, 12.75)
    if ((z < -1.5 || z > 11.5) && Math.abs(x - 6) < 1.6) next = clamp(next, 4.45, 7.55)
    if (!solid(next, z)) x = next
    const near = Math.abs(x - 6) < 1.6
    const end = near && open('rally') ? -2.45 : -1.58
    const start = near && open('station') ? 12.45 : 11.58
    next = clamp(z + dz / steps, end, start)
    if (!solid(x, next)) z = next
  }
  return { ...pose, x, y: 1.6, z }
}
