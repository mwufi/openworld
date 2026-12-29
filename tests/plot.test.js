import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { checkPlot, unrealRows } from '../sdk/plot.js'
import kit from '../examples/market/kit.json' with { type: 'json' }
import scene from '../examples/market/layout.json' with { type: 'json' }
import { Group } from 'three'
import { plotGroup } from '../sdk/three.js'

const lantern = (x, z) => ({ piece: 'lantern', x, z, turn: 0 })
const run = (...items) => checkPlot(kit, { ...scene, items })
test('the local market is reproducible in metres and in Unreal centimetres', () => {
  const result = checkPlot(kit, scene)
  assert.equal(result.ok, true)
  assert.equal(result.cost, 18)
  assert.deepEqual(result.route, [
    [3, 5],
    [3, 4],
    [3, 3],
    [3, 2],
    [3, 1],
    [3, 0],
  ])
  assert.deepEqual(result.placements[0], { piece: 'noodles', x: 1, z: 2, turn: 2 })
  assert.deepEqual(result.placements[1], { piece: 'tea', x: 10, z: 3, turn: 3 })
  assert.deepEqual(unrealRows(result.placements)[1], {
    Name: 'piece_1',
    Piece: 'tea',
    X: -300,
    Y: 1000,
    Z: 0,
    Yaw: 270,
  })
})
test('a legal row of kiosks can still block the only route', () => {
  const wall = Array.from({ length: kit.columns }, (_, x) => lantern(x, 3))
  assert.equal(run(...wall).error.code, 'blocked')
  assert.equal(run(...wall.slice(1)).ok, true)
  // No row wrap and no diagonal squeeze between obstacles.
  assert.equal(
    run(...wall.slice(1), ...Array.from({ length: 6 }, (_, x) => lantern(x, 2))).error.code,
    'blocked',
  )
  assert.equal(run(...wall.slice(1), lantern(0, 2)).error.code, 'blocked')
  assert.equal(run(...wall.slice(0, -1), lantern(6, 2)).error.code, 'blocked')
})
test('accept only declared data, target, budget and base version', () => {
  for (const [change, code] of [
    [{ script: 'name' }, 'format'],
    [{ plot: 'private' }, 'target'],
    [{ kit: 'unknown' }, 'target'],
    [{ base: 5 }, 'stale'],
    [{ items: [null] }, 'fields'],
    [{ items: [{ ...lantern(1, 1), href: 'https://other.example' }] }, 'fields'],
    [{ items: [{ ...lantern(1, 1), piece: 'constructor' }] }, 'piece'],
    [{ items: [{ ...lantern(1, 1), turn: 4 }] }, 'turn'],
    [{ items: [lantern(Infinity, 1)] }, 'bounds'],
    [{ items: [lantern(1.5, 2)] }, 'bounds'],
    [{ items: [lantern(3, 0)] }, 'reserved'],
    [{ items: [lantern(3, 5)] }, 'reserved'],
    [{ items: [lantern(4, 0)] }, 'reserved'],
    [{ items: [lantern(0, 0), lantern(0, 0)] }, 'overlap'],
    [{ items: [{ piece: 'tea', x: 6, z: 1, turn: 0 }] }, 'bounds'],
    [{ items: [{ piece: 'tea', x: 6, z: 1, turn: 1 }, lantern(6, 2)] }, 'overlap'],
  ])
    assert.equal(checkPlot(kit, { ...scene, ...change }).error.code, code)
  assert.equal(checkPlot({ ...kit, budget: 16 }, scene).error.code, 'budget')
  assert.equal(checkPlot({ ...kit, meters: NaN }, scene).error.code, 'kit')
  assert.equal(checkPlot({ ...kit, pieces: [...kit.pieces, kit.pieces[0]] }, scene).error.code, 'kit')
  assert.equal(checkPlot({ ...kit, entry: kit.exit }, scene).error.code, 'kit')
})
test('local agent commands emit readable JSON and keep failed rows out of the Unreal import', () => {
  const call = (...args) =>
    spawnSync(process.execPath, ['examples/tools/check-plot.mjs', 'examples/market/kit.json', ...args], {
      encoding: 'utf8',
    })
  const ue = call('examples/market/layout.json', '--unreal')
  assert.equal(ue.status, 0)
  assert.deepEqual(JSON.parse(ue.stdout), unrealRows(checkPlot(kit, scene).placements))
  const bad = call('examples/market/kit.json', '--unreal')
  assert.equal(bad.status, 1)
  assert.equal(bad.stdout, '')
  assert.equal(JSON.parse(bad.stderr).error.code, 'format')
  assert.equal(call('missing.json').status, 2)
})

test('the Three.js adapter checks the whole layout before constructing any game objects', () => {
  let calls = 0
  const factories = Object.fromEntries(
    kit.pieces.map(({ id }) => [
      id,
      () => {
        calls++
        return new Group()
      },
    ]),
  )
  assert.throws(() => plotGroup(Group, kit, { ...scene, base: 1 }, factories), /revision/)
  assert.throws(() => plotGroup(Group, kit, scene, { ...factories, lantern: undefined }), /lantern/)
  assert.equal(calls, 0)
  const group = plotGroup(Group, kit, scene, factories)
  assert.equal(group.children.length, scene.items.length)
  const tea = group.children[1]
  assert.equal(tea.name, 'tea')
  assert.deepEqual(tea.position.toArray(), [10, 0, 3])
  assert.equal(tea.rotation.y, -Math.PI * 1.5)
  assert.equal(group.parent, null)
})
