import { walkCoast } from './coast-route.js'
import { tower, lift, gallery, landing, atLift, onGallery } from './lighthouse-route.js'
import { deck } from './harbor-floor.js'
import { eye } from '../../../sdk/geometry.js'

export const prisms = [
  { id: 1, name: 'Pier prism', x: 35, z: 6, y: deck, color: 0x18eaff },
  { id: 2, name: 'Market prism', x: 14, z: -7.5, y: 0, color: 0xffb422 },
]
const distance = (p, target) => Math.hypot(p.x - target.x, p.z - target.z)
const square = { x: 14, z: 6 }
const corner = { x: 14, z: 29 }
const plaza = { x: 0, z: 6 }

export function trip(pose) {
  return { found: 0, lit: false, ride: null, height: onGallery(pose) ? gallery : landing }
}

export function restore(trail, data) {
  if (!data || !Number.isInteger(data.found) || data.found < 0 || data.found > 3) return
  trail.found |= data.found
  if (data.found === 3 && data.lit === true) trail.lit = true
}

export function liftAction(trail, pose) {
  if (trail.ride) return 'Riding lift'
  if (!atLift(pose)) return
  if (onGallery(pose)) return 'Ride down'
  if (trail.found === 3) return trail.lit ? 'Ride up' : 'Light beacon'
}

// Keep the view under the player's control while the car carries them.
// The position is eased to the middle of the platform before it clears the rail.
export function stepTrip(trail, pose, axes, dt, open, useLift, reducedMotion) {
  if (!trail.ride && useLift && liftAction(trail, pose)) {
    const down = onGallery(pose)
    if (!down) trail.lit = true
    trail.ride = { x: pose.x, z: pose.z, from: trail.height, to: down ? landing : gallery, elapsed: 0 }
  }
  const ride = trail.ride
  if (ride) {
    ride.elapsed += dt
    const t = reducedMotion ? 1 : Math.min(1, ride.elapsed / 2.9)
    const center = Math.min(1, t * 4)
    trail.height = ride.from + (ride.to - ride.from) * (t * t * (3 - 2 * t))
    if (t >= 1) trail.ride = null
    return {
      ...pose,
      x: ride.x + (lift.x - ride.x) * center,
      y: trail.height + eye,
      z: ride.z + (lift.z - ride.z) * center,
    }
  }

  const next = walkCoast(pose, axes, dt, open)
  for (const prism of prisms) {
    if (!(trail.found & prism.id) && distance(next, prism) < 1.55) trail.found |= prism.id
  }
  return next
}

// Aim along the public paths. A straight line to a landmark can lead into water.
export function waypoint(trail, p) {
  const count = Number(!!(trail.found & 1)) + Number(!!(trail.found & 2))
  const progress = 'Prisms ' + count + ' / 2'
  const route = (name, point, label = progress) => ({
    name,
    label,
    meters: Math.ceil(distance(p, point)),
    // Zero yaw looks north. Positive screen rotation points right.
    angle: Math.atan2(point.x - p.x, p.z - point.z) + p.yaw,
  })
  if (trail.ride) return route(trail.ride.to === gallery ? 'Going up' : 'Going down', lift, 'Lighthouse lift')
  if (onGallery(p)) {
    if (atLift(p)) return route('Ride down', lift, 'Lighthouse · E')
    const angle = Math.atan2(p.z - tower.z, p.x - tower.x)
    const next = angle - Math.sign(angle) * 0.64
    if (Math.abs(angle) > 0.85)
      return route(
        'Back to lift',
        { x: tower.x + 2.6 * Math.cos(next), z: tower.z + 2.6 * Math.sin(next) },
        'Lookout',
      )
    return route('Back to lift', lift, 'Lookout')
  }
  const onBridge = p.z > 15
  const onJetty = p.x > 18.45
  if (trail.found === 3 && !trail.lit) {
    if (atLift(p)) return route('Light beacon', lift, 'Two prisms · E')
    if (p.z > 27.55) return route('Lighthouse lift', lift)
    if (onJetty || p.z < 4.55 || p.x < 12.5 || p.x > 15.5) return route('Market square', square)
    return route('Lighthouse bridge', corner)
  }
  if (trail.lit && atLift(p)) return route('Ride up', lift, 'Beacon lit · E')
  if (onBridge && p.x < 12.5) return route('Bridge', corner, trail.lit ? 'Beacon lit' : progress)
  if (trail.lit) {
    if (p.x > 18.45 || p.z < 4.55 || p.z > 7.45) return route('Market square', square, 'Beacon lit')
    return route('Village gates', plaza, 'Beacon lit')
  }
  if (onBridge) return route('Market square', square)
  const aim = trail.found === 1 || (!trail.found && p.z < 4.55) ? prisms[1] : prisms[0]
  if (aim === prisms[1] && (p.x > 15.5 || p.x < 12)) return route('Market square', square)
  if (aim === prisms[0] && (p.z < 4.55 || p.z > 7.45)) return route('Market square', square)
  return route(aim.name, aim)
}
