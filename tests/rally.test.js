import test from 'node:test'
import assert from 'node:assert/strict'
import { race, move, distance } from '../worlds/rally/track.js'
const start = { x: 0, y: 1.6, z: -1, yaw: 0, pitch: 0, fov: 62 }
const drive = { forward: 1, side: 0 }

test('a complete run gives a finite score and can be driven back through a narrow gate', () => {
  const game = race()
  let p = start
  for (let i = 0; i < 600 && !game.done; i++) p = move(game, p, drive, i % 70 === 0, 0.075, true)
  assert.ok(game.done)
  assert.equal(game.boosts, 0)
  assert.ok(game.gems > 0 && game.gems <= 15)
  assert.ok(Number.isInteger(game.score) && game.score > 0)
  assert.ok(-p.z >= distance)
  p = { ...p, x: 4, yaw: Math.PI }
  for (let i = 0; i < 300; i++) p = move(game, p, drive, false, 0.075, false)
  assert.ok(p.z < 0, 'a closed portal stops the car')
  p = move(game, p, drive, false, 0.075, true)
  assert.ok(Math.abs(p.x) <= 1.6)
  assert.ok(p.z >= 0 && p.z < 0.5)
})
test('a swept pickup only counts once, and obstacles slow a driver unless boosting', () => {
  const game = race()
  game.speed = 35
  const p = move(game, { ...start, z: -15 }, drive, true, 0.09, true)
  assert.ok(-p.z >= 16)
  assert.equal(game.gems, 1)
  move(game, { ...start, z: -15 }, drive, true, 0.09, true)
  assert.equal(game.gems, 1)
  game.speed = 18
  game.turbo = 0
  move(game, { ...start, z: -30 }, drive, false, 0.09, true)
  assert.ok(game.crash > 0)
})
