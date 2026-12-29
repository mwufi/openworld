// The rules of the range. No DOM here, so node:test can run all of it.
// Players stand at the counter and shoot along positive Z.
export const magazine = 12
export const counter = { z: 9, height: 1 }
export const back = 26
const rate = 0.14 // Seconds between corks while the trigger is held
const reloading = 1.1
const down = 2 // Seconds before a fallen target returns

// Plywood waves, nearest first. Targets stand just behind them.
export const rows = [
  { z: 14, height: 0.95, wave: 1.4 },
  { z: 18, height: 1.35, wave: 1.1 },
  { z: 22, height: 1.95, wave: 1.7 },
]
export const crest = (row, x) => row.height + 0.16 * Math.abs(Math.sin((x * Math.PI) / row.wave / 2))

export const lineup = () =>
  [
    { row: 0, x: 0, radius: 0.5, points: 10, steady: true },
    { row: 0, x: 3.6, radius: 0.5, points: 10, phase: 1 },
    { row: 0, x: -3.6, radius: 0.5, points: 10, phase: 3 },
    { row: 1, x: 2, radius: 0.45, points: 25, phase: 0, span: 2.6, speed: 0.7 },
    { row: 1, x: -2, radius: 0.45, points: 25, phase: 2, span: 2.6, speed: 0.7 },
    { row: 2, x: 0, radius: 0.4, points: 50, phase: 4, span: 5, speed: 0.9 },
    { row: 2, x: 0, radius: 0.4, points: 50, phase: 1.4, span: 5, speed: 0.6 },
  ].map((target) => ({ phase: 0, span: 0, speed: 0, hit: -Infinity, ...target }))

// Where a target is now. `up` runs from 0, behind the wave, to 1.
export function place(target, time) {
  const row = rows[target.row]
  const x = target.x + target.span * Math.sin(time * target.speed + target.phase)
  const bob = target.steady ? 1 : Math.sin(time * 0.8 + target.phase * 2) * 3 + 2
  const up = Math.max(0, Math.min(1, bob, (time - target.hit - down) * 5))
  return { x, y: row.height + 0.62 * up - target.radius * (1 - up), z: row.z + 0.05, up }
}

// Follow a ray to the first thing it touches. Waves and the counter stop corks.
export function trace(from, ray, targets, time) {
  if (ray.z <= 0) return null
  const at = (z) => {
    const t = (z - from.z) / ray.z
    return { x: from.x + ray.x * t, y: from.y + ray.y * t, z }
  }
  if (from.z < counter.z && at(counter.z).y < counter.height) return { point: at(counter.z) }
  for (const [i, row] of rows.entries()) {
    const point = at(row.z)
    if (point.y < crest(row, point.x)) return { point }
    for (const target of targets) {
      const spot = place(target, time)
      const miss = Math.hypot(point.x - spot.x, point.y - spot.y) / target.radius
      if (target.row === i && spot.up > 0 && miss <= 1)
        return { point, target, points: target.points * (miss < 0.35 ? 2 : 1) }
    }
  }
  return { point: at(back) }
}

// Nudge a unit vector by up to `spread` radians.
export function scatter(ray, spread, random = Math.random) {
  const angle = random() * Math.PI * 2,
    r = Math.sqrt(random()) * spread
  const flat = Math.hypot(ray.x, ray.z) || 1
  const side = { x: -ray.z / flat, z: ray.x / flat }
  const u = Math.cos(angle) * r,
    v = Math.sin(angle) * r
  const x = ray.x + side.x * u - side.z * ray.y * v,
    y = ray.y + flat * v,
    z = ray.z + side.z * u + side.x * ray.y * v
  const length = Math.hypot(x, y, z)
  return { x: x / length, y: y / length, z: z / length }
}

export const load = () => ({ ammo: magazine, wait: 0, reload: 0, queued: false })

// Advance the popgun. Returns true on the step that fires a cork.
export function step(gun, dt, { held = false, pressed = false, reload = false, auto = false }) {
  gun.wait = Math.max(0, gun.wait - dt)
  if (gun.reload > 0) {
    gun.reload = Math.max(0, gun.reload - dt)
    if (gun.reload === 0) gun.ammo = magazine
    return false
  }
  if ((reload && gun.ammo < magazine) || (auto && gun.ammo === 0)) {
    gun.reload = reloading
    gun.queued = false
    return false
  }
  // Remember a quick click that lands between two corks.
  gun.queued ||= pressed
  if (gun.wait > 0 || !(held || gun.queued)) return false
  gun.queued = false
  if (gun.ammo === 0) return false
  gun.ammo--
  gun.wait = rate
  return true
}
