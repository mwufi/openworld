// Locations are shared by the physical scenery, walking surface and compass.
export const tower = { x: 0.6, z: 29 }
export const lift = { x: 5.05, z: 29 }
export const landing = 1.35
export const gallery = 8.16
export const bridgeHeight = (z) => Math.max(0, Math.min(1, (z - 18) / 9.25)) * landing

export function lighthouseFloor(x, z, upstairs) {
  if (upstairs) {
    const r = Math.hypot(x - tower.x, z - tower.z)
    if (r >= 1.7 && r <= 3.35) return gallery
    if (x >= 3.18 && x <= 5.8 && Math.abs(z - lift.z) <= 1.03) return gallery
    return null
  }
  if (x >= 12.5 && x <= 15.5 && z >= 18 && z <= 30.45) return bridgeHeight(z)
  if (z >= 27.55 && z <= 30.45 && x >= 6.4 && x < 12.5) return landing
  if (Math.abs(z - lift.z) <= 1.03 && x >= 4.35 && x < 6.4) return landing
  return null
}

export function atLift({ x, z }) {
  return x >= 4.34 && x <= 6.25 && Math.abs(z - lift.z) <= 1.04
}
export function onGallery({ x, y, z }) {
  return y > gallery && lighthouseFloor(x, z, true) !== null
}
