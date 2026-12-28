import test from 'node:test'
import assert from 'node:assert/strict'
import kit from '../examples/market/kit.json' with { type: 'json' }
import layout from '../examples/market/layout.json' with { type: 'json' }
import { checkPlot } from '../sdk/plot.js'
import { walk, colliders } from '../examples/market/play/walk.js'
import { isMarket } from '../examples/market/draw.js'

test('the playable market uses the same path and solid objects as the proposed layout', () => {
  const moved = { ...layout, items: [...layout.items, { piece: 'tree', x: 3, z: 3, turn: 0 }] }
  const { route } = checkPlot(kit, moved)
  const blocks = colliders(kit, moved)
  const start = { x: 6, y: 1.6, z: 10, yaw: 0 }
  const axes = { forward: 1, side: 0 }
  const open = () => true
  const insideNewTree = { ...start, z: 6 }
  const safe = walk(insideNewTree, axes, 0, blocks, open)
  assert.equal(safe.z, 10.6)
  assert.ok(walk(safe, axes, 0.1, blocks, open).z < safe.z)
  assert.ok(walk(start, axes, 4, blocks, open).z > 7)
  let p = start
  for (const [x, z] of route.slice(1)) {
    p.yaw = Math.atan2(p.x - x * 2, p.z - z * 2)
    p = walk(p, axes, 0.5, blocks, open)
    assert.ok(Math.hypot(p.x - 2 * x, p.z - 2 * z) < 0.00001)
  }
  p.yaw = 0
  assert.ok(walk(p, axes, 0.65, blocks, open).z < -2)
  assert.ok(walk(p, axes, 0.65, blocks, () => false).z > -2)
  assert.equal(isMarket(kit), true)
  assert.equal(isMarket({ ...kit, pieces: [...kit.pieces].reverse(), revision: 90 }), true)
  assert.equal(isMarket({ ...kit, meters: 1 }), false)
  assert.equal(isMarket({ ...kit, budget: 400 }), false)
})
