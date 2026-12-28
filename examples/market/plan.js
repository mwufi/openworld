// A walkable scale model uses two units per cell so the standard Door arch
// stays the same size. Game kits and Unreal rows use the owner's actual meters.
export function plan({ columns, rows, entry, exit }) {
  const live = entry[1] === rows - 1 && exit[1] === 0
  const front = { x: 2 * exit[0], z: -2 }
  const rear = { x: 2 * entry[0], z: 2 * rows }
  const start = { x: rear.x, z: 2 * entry[1] + (live ? 0.6 : 0) }
  return { live, front, rear, start, columns, rows }
}

export function facing(route) {
  const [[x, z], [nextX, nextZ]] = route
  return Math.atan2(x - nextX, z - nextZ)
}
