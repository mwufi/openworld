export const quay = 19
export const jetty = 26
export const deck = -2.4

export function pierHeight(x) {
  return x <= quay ? 0 : deck * Math.min(1, (x - quay) / (jetty - quay))
}

// These are clearances for the center of a pedestrian. The wooden ramp
// meets the square flush and drops down to the moorings, above the sea.
export function harborFloor(x, z) {
  if (x >= 8.7 && x <= 36.45 && z >= 4.55 && z <= 7.45) return pierHeight(x)
  if (x >= 32.65 && x <= 36.45 && z >= 2.95 && z <= 9.05) return deck

  // The lane runs from the market belfry to the lighthouse bridge.
  if (x >= 12.5 && x <= 15.5 && z >= 14.45 && z <= 18) return 0
  if (x >= 12 && x <= 18.42 && z >= -9.3 && z < 4.55) {
    if (x >= 16.1 && ((z > -7.8 && z < -2.5) || (z > -1 && z < 3.8))) return null
    return 0
  }
  if (x >= 9.5 && x <= 18.42 && z >= 4.55 && z <= 14.45) {
    if (x < 12.1 && z > 8.35 && z < 11.25) return null
    if (Math.hypot(x - 10.35, z - 13.65) < 1.12) return null
    if (Math.hypot(x - 17.42, z - 12.25) < 1.42) return null
    return 0
  }
  return null
}
