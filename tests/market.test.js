import test from 'node:test'
import assert from 'node:assert/strict'
import kit from '../examples/market/kit.json' with { type: 'json' }
import layout from '../examples/market/layout.json' with { type: 'json' }
import { checkPlot } from '../sdk/plot.js'
import { walk, colliders } from '../examples/market/play/walk.js'
import { isMarket } from '../examples/market/draw.js'
import { facing, plan } from '../examples/market/plan.js'
import { marketManifest } from '../examples/market/manifest.js'
import { atExit, entrance } from '../sdk/geometry.js'
import { parseManifest } from '../browser/manifest.js'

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

test('doors, walking and rotated footprints agree on a wide custom district with offset entrances', () => {
  const rules = {
    ...kit,
    kit: 'docks',
    meters: 5,
    columns: 11,
    rows: 5,
    entry: [1, 4],
    exit: [9, 0],
    reserved: [],
    pieces: [{ id: 'yard', width: 4, depth: 1, cost: 2 }],
  }
  const draft = { ...layout, kit: rules.kit, items: [{ piece: 'yard', x: 3, z: 1, turn: 1 }] }
  const { route } = checkPlot(rules, draft)
  const map = colliders(rules, draft)
  assert.equal(map.solid(6, 8), true)
  assert.equal(map.solid(8, 2), false)
  assert.equal(map.solid(6, 0), false)
  const raw = marketManifest({ name: 'Dock 7', kit: rules, layout: draft, revision: 4 }, null, false)
  const { doors } = parseManifest(raw, 'https://pier.example/')
  const { start } = raw
  assert.deepEqual(start, { x: 2, z: 8, yaw: facing(route) })
  assert.equal(doors[0].x, 2)
  assert.equal(doors[1].x, 18)
  assert.equal(map.live, true)
  const axes = { forward: 1, side: 0 }
  const open = () => true
  let p = { x: 2, y: 1.6, z: 8, yaw: facing(route), fov: 62, pitch: 0 }
  for (const [x, z] of route.slice(1)) {
    p.yaw = Math.atan2(p.x - x * 2, p.z - z * 2)
    p = walk(p, axes, 0.5, map, open)
    assert.ok(Math.hypot(p.x - x * 2, p.z - z * 2) < 1e-6)
  }
  p.yaw = 0
  assert.ok(atExit(walk(p, axes, 0.55, map, open), doors[1]))
  const back = entrance(doors[0], 62)
  back.yaw = Math.PI
  assert.ok(atExit(walk(back, axes, 0.33, map, open), doors[0]))
  assert.equal(walk({ ...start, x: 6, yaw: 0 }, axes, 0, map, open).x, start.x)
})

test('a private walkthrough can start inside a layout and stays within its grid', () => {
  const rules = { ...kit, entry: [1, 2], exit: [2, 2] }
  const { live, start } = plan(rules)
  assert.equal(live, false)
  assert.deepEqual(start, { x: 2, z: 4 })
  const p = { ...start, yaw: facing([rules.entry, rules.exit]) }
  const blocks = colliders(rules, { items: [] })
  const end = walk(p, { forward: 1, side: 0 }, 10, blocks, () => true)
  assert.equal(end.x, 12.75)
  assert.ok(Math.abs(end.z - 4) < 1e-6)
})
