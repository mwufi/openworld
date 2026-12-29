import test from 'node:test'
import assert from 'node:assert/strict'
import { atLift, gallery, landing, lift } from '../coast/src/lighthouse-route.js'
import { trip, restore, waypoint, stepTrip, liftAction, prisms } from '../coast/src/beacon-trip.js'

const idle = { forward: 0, side: 0 }
const closed = () => false
const pose = ({ ...position }) => ({ yaw: 0, pitch: 0, fov: 62, ...position, y: position.y + 1.6 })
const atStation = pose({ ...lift, y: landing })
function step(state, p, action = false, instant = false) {
  return stepTrip(state, p, idle, 0.1, closed, action, instant)
}

test('both prisms are needed, in either order, and the trip is reversible', () => {
  for (const order of [prisms, prisms.toReversed()]) {
    const state = trip(atStation)
    assert.equal(liftAction(state, atStation), undefined)
    step(state, pose(order[0]))
    step(state, pose(order[0]))
    assert.equal(state.found, order[0].id)
    assert.equal(step(state, atStation, true).y, atStation.y)
    assert.equal(state.lit, false)
    step(state, pose(order[1]))
    assert.equal(liftAction(state, atStation), 'Light beacon')
    let p = step(state, atStation, true)
    assert.ok(state.lit)
    assert.ok(p.y > atStation.y)
    for (let i = 0; i < 30; i++) {
      const next = step(state, p)
      assert.ok(next.y >= p.y)
      p = next
    }
    assert.equal(p.y, gallery + 1.6)
    assert.equal(liftAction(state, p), 'Ride down')
    assert.equal(liftAction(state, { ...p, x: 2.5 }), undefined)
    p = step(state, p, true, true)
    assert.ok(atLift(p))
    assert.ok(Math.abs(p.y - atStation.y) < 0.001)
    assert.equal(liftAction(state, p), 'Ride up')
  }
})

test('the compass takes the player along the pier and around the elbow of the bridge', () => {
  const state = trip(atStation)
  const direction = (x, z) => waypoint(state, { x, z, y: 1.6, yaw: 0 }).name
  assert.equal(direction(10, 6), 'Pier prism')
  assert.equal(direction(14, -3), 'Market prism')
  restore(state, { found: 1, lit: true })
  assert.equal(state.lit, false)
  assert.equal(direction(34, 6), 'Market square')
  assert.equal(direction(14, 6), 'Market prism')
  restore(state, { found: 3 })
  assert.equal(direction(14, -7), 'Market square')
  assert.equal(direction(14, 6), 'Lighthouse bridge')
  assert.equal(direction(14, 28.9), 'Lighthouse lift')
  assert.equal(direction(lift.x, lift.z), 'Light beacon')
  restore(state, { found: 3, lit: true })
  assert.equal(direction(5, 29), 'Ride up')
  assert.equal(direction(14, 6), 'Village gates')
})
