import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera } from 'three'
import { aperture, spawn, walk } from '../coast/src/portal.js'

function clip(x, z, yaw = 0, aspect = 1.6, pitch = 0) {
  const cam = new PerspectiveCamera(62, aspect, 0.015, 310)
  cam.position.set(x, 1.6, z)
  cam.rotation.set(pitch, yaw, 0, 'YXZ')
  cam.updateMatrixWorld()
  return aperture(cam)
}
test('the opening is bidirectional and disappears behind the player', () => {
  assert.equal(clip(0, 8, Math.PI), null)
  assert.equal(clip(0, -8), null)
  assert.match(clip(0, 8), /^polygon\(/)
  assert.match(clip(0, -8, Math.PI), /^polygon\(/)
})
test('oblique crossings keep the projected arch within the viewport', () => {
  for (const aspect of [0.45, 1.6, 2.2]) {
    for (const z of [-0.15, -0.01, 0.01, 0.15]) {
      for (const pitch of [-0.25, 0, 0.25]) {
        for (const yaw of [-Math.PI / 2, Math.PI / 2]) {
          const mask = clip(0.73, z, yaw, aspect, pitch)
          assert.ok(mask && !/Infinity|NaN/.test(mask))
          const coords = mask.match(/-?[0-9.]+(?=%)/g).map(Number)
          assert.ok(coords.length >= 6)
          assert.ok(coords.every((n) => n >= 0 && n <= 100))
        }
      }
    }
  }
})
test('at the threshold the destination fills the view', () => {
  const mask = clip(0, 0.01)
  assert.equal(clip(0, 0), mask)
  for (const x of [0, 100])
    for (const y of [0, 100]) {
      assert.ok(mask.includes(x.toFixed(4) + '% ' + y.toFixed(4) + '%'))
    }
})
test('a loading world cannot be entered, even while holding forward', () => {
  const p = { ...spawn(), dz: -0.25, dy: 1 }
  for (let i = 0; i < 60; i++) walk(p, false)
  assert.ok(p.z > 0)
  assert.equal(p.y, 1.6)
  for (let i = 0; i < 4; i++) walk(p, true)
  assert.ok(p.z < 0)
})
test('crossing beside the arch is blocked and the user can slide back', () => {
  const p = { ...spawn(), x: 3, dz: -0.25 }
  for (let i = 0; i < 60; i++) walk(p, true)
  assert.ok(p.z > 0)
  p.dx = -0.1
  for (let i = 0; i < 22; i++) walk(p, true)
  assert.ok(p.z < 0)
})
