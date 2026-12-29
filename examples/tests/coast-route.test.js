import test from 'node:test'
import assert from 'node:assert/strict'
import { walkCoast } from '../coast/src/coast-route.js'
import { atExit } from '../../sdk/geometry.js'
import { readFileSync } from 'node:fs'

const { start, doors } = JSON.parse(readFileSync(new URL('../coast/site/door.json', import.meta.url)))
const closed = () => false
function travel(p, meters, strafe = 0, open = closed) {
  const length = Math.hypot(meters, strafe)
  return walkCoast(p, { forward: meters / length, side: strafe / length }, length / 3.8, open)
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.09, a + ' should be near ' + b)
const home = { y: 1.6, pitch: 0, fov: 62, ...start }
test('direct visits face a continuous path from the terrace to the end of the pier', () => {
  const end = travel(home, 45)
  near(end.x, 36.45)
  near(end.y, -0.8)
  const ramp = travel(home, 24)
  near(ramp.y, 0.4)
  const back = travel(end, -end.x)
  near(back.x, 0)
  near(back.y, 1.6)
  near(travel({ ...ramp, z: 6 }, 0, 5).z, 7.45)
  near(travel({ ...home, z: 3 }, 12).x, 7.55)
  const market = travel(travel(home, 15.5), 0, -14)
  near(market.z, -8)
  near(market.y, 1.6)
})
test('doors keep the same approach, prevent tunneling and let stranded players back out', () => {
  for (const [i, gate] of doors.entries()) {
    const p = { ...home, yaw: gate.yaw ?? 0, x: 0 }
    const outside = travel(p, 10)
    near(outside.z, i === 0 ? 0.94 : 11.06)
    const threshold = travel(p, 10, 0, (id) => id === gate.id)
    assert.ok(atExit(threshold, { x: 0, y: 0, z: 0, yaw: 0, ...gate }))
    const edge = { ...p, z: i ? 11.85 : 0.15 }
    near(travel(edge, 1).z, edge.z)
    near(travel(edge, -2).z, i ? 9.85 : 2.15)
    near(travel({ ...p, x: 1.7 }, 10, 0, () => true).z, outside.z)
  }
})

test('the causeway rises to the lighthouse and the gallery stays above the island', () => {
  const square = travel(home, 15.5)
  const mid = travel(square, 0, 16.625)
  near(mid.y, 1.6 + 1.35 / 2)
  near(travel(mid, 5).x, 15.5)
  const elbow = travel(square, 0, 23)
  near(elbow.y, 2.95)
  const station = travel(elbow, -9)
  near(station.x, 5)
  near(station.z, 29)
  near(travel(station, -5).x, 4.35)
  const deck = { ...station, y: 9.76 }
  near(travel(deck, 18).x, 5.8)
  const balcony = travel(deck, -5)
  near(balcony.x, 2.3)
  near(balcony.y, 9.76)
  const rail = travel(balcony, 0, -5)
  near(Math.hypot(rail.x - 0.6, rail.z - 29), 3.35)
})
