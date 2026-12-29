import test from 'node:test'
import assert from 'node:assert/strict'
import { crest, lineup, load, magazine, place, rows, scatter, step, trace } from '../range/play/rules.js'

const eye = { x: 0, y: 1.6, z: 7.5 }
function toward(point) {
  const ray = { x: point.x - eye.x, y: point.y - eye.y, z: point.z - eye.z }
  const length = Math.hypot(ray.x, ray.y, ray.z)
  return { x: ray.x / length, y: ray.y / length, z: ray.z / length }
}

test('a level shot from the start hits the steady target, which falls and comes back', () => {
  const targets = lineup()
  const ahead = { x: 0, y: 0, z: 1 }
  const hit = trace(eye, ahead, targets, 5)
  assert.equal(hit.target, targets[0])
  assert.equal(hit.points, 20, 'the middle ring pays double')
  hit.target.hit = 5
  assert.notEqual(trace(eye, ahead, targets, 5.1).target, targets[0])
  assert.equal(trace(eye, ahead, targets, 8).target, targets[0])
})

test('every target can be hit where it is drawn, at some point in its cycle', () => {
  for (const target of lineup()) {
    let hits = 0
    for (let time = 0; time < 20; time += 0.25) {
      const spot = place(target, time)
      if (spot.up === 1 && trace(eye, toward(spot), [target], time).target) hits++
    }
    assert.ok(hits > 10)
  }
})

test('waves and the counter stop corks, and nothing is hit behind the player', () => {
  const targets = lineup()
  const wave = trace(eye, toward({ x: 0.8, y: 0.8, z: rows[0].z }), targets, 0)
  assert.equal(wave.target, undefined)
  assert.ok(wave.point.y < crest(rows[0], wave.point.x))
  assert.equal(trace(eye, toward({ x: 0, y: 0, z: 9.5 }), targets, 0).point.z, 9)
  assert.equal(trace(eye, { x: 0, y: 0, z: -1 }, targets, 0), null)
})

test('scatter stays a unit vector inside the requested cone', () => {
  const ray = toward({ x: 3, y: 3, z: 14 })
  assert.deepEqual(scatter({ x: 0, y: 0, z: 1 }, 0), { x: 0, y: 0, z: 1 })
  for (let i = 0; i < 200; i++) {
    const s = scatter(ray, 0.02)
    assert.ok(Math.abs(Math.hypot(s.x, s.y, s.z) - 1) < 1e-9)
    assert.ok(s.x * ray.x + s.y * ray.y + s.z * ray.z >= Math.cos(0.0201))
  }
})

test('a held trigger fires at a limited rate until the magazine is empty', () => {
  const gun = load()
  let fired = 0
  for (let i = 0; i < 60; i++) fired += step(gun, 1 / 60, { held: true })
  assert.ok(fired >= 6 && fired <= 8)
  for (let i = 0; i < 300; i++) fired += step(gun, 1 / 60, { held: true })
  assert.equal(fired, magazine)
  assert.equal(gun.ammo, 0)
  assert.equal(step(gun, 0.01, { reload: true }), false)
  for (let i = 0; i < 80; i++) step(gun, 1 / 60, {})
  assert.equal(gun.ammo, magazine)
})

test('a quick second click waits for the gun, and an empty gun can load itself', () => {
  const gun = load()
  assert.equal(step(gun, 0.01, { pressed: true }), true)
  assert.equal(step(gun, 0.01, { pressed: true }), false)
  assert.equal(step(gun, 0.2, {}), true)
  assert.equal(step(gun, 0.2, {}), false)
  gun.ammo = 0
  step(gun, 0.1, { auto: true })
  for (let i = 0; i < 12; i++) step(gun, 0.1, { auto: true })
  assert.equal(gun.ammo, magazine)
})
