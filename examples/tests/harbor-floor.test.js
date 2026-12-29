import { test } from 'node:test'
import assert from 'node:assert/strict'
import { harborFloor } from '../coast/src/harbor-floor.js'

test('the harbor has a continuous path to each signal and the lighthouse bridge', () => {
  for (const x of [12.5, 14, 15.5]) {
    for (let z = -80; z <= 180; z++) assert.equal(harborFloor(x, z / 10), 0)
  }
  for (const z of [4.55, 6, 7.45]) {
    let last = 0
    for (let n = 87; n <= 360; n++) {
      const h = harborFloor(n / 10, z)
      assert.ok(Number.isFinite(h))
      assert.ok(last >= h && last - h < 0.035)
      last = h
    }
    assert.equal(last, -2.4)
  }
  for (const [x, z, height] of [
    [14, -7.5, 0],
    [35, 6, -2.4],
  ])
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16
      assert.equal(harborFloor(x + 1.3 * Math.cos(a), z + 1.3 * Math.sin(a)), height)
    }
})

test('the market stalls, café tables and open water are outside the path', () => {
  for (const [x, z] of [
    [10, -1],
    [17.5, -4],
    [17.5, 1],
    [10.4, 9],
    [17.42, 12.25],
    [17.5, 16],
    [20, 8],
    [22, 4],
    [32, 3],
    [37, 6],
    [33, 9.4],
  ])
    assert.equal(harborFloor(x, z), null)
  assert.equal(harborFloor(18, -2), 0)
  assert.equal(harborFloor(22.5, 6), -1.2)
  assert.equal(harborFloor(33.5, 3.2), -2.4)
})
