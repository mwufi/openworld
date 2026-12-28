import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { loadDistrict, validateDistrict, workshopProtocol } from '../sdk/workshop.js'
import { linkZone, plotGroup } from '../sdk/three.js'
import { Group, Vector3 } from 'three'
import kit from '../examples/market/kit.json' with { type: 'json' }
import layout from '../examples/market/layout.json' with { type: 'json' }

const url = 'https://projects.example/v1/projects/market'
const scene = {
  protocol: workshopProtocol,
  id: 'market',
  revision: 8,
  layout: { ...layout, base: 8 },
  assets: { sign: { width: 16, height: 16, href: '/v1/projects/market/revisions/8/assets/sign.png' } },
}

test('a game accepts only its own kit, plot, version and declared texture addresses', () => {
  const read = (changes, href = url) => validateDistrict(kit, { ...scene, ...changes }, href)
  assert.equal(read({}).kit.revision, 8)
  assert.equal(kit.revision, 7)
  assert.equal(read({}, url + '/revisions/8').assets.sign.href, url + '/revisions/8/assets/sign.png')
  assert.throws(() => read({}, url + '/revisions/7'), /version/)
  assert.throws(() => read({ id: 'other' }))
  assert.throws(() =>
    read({ assets: { sign: { ...scene.assets.sign, href: 'https://tracker.example/abc' } } }),
  )
  assert.throws(() => read({ assets: { sign: { ...scene.assets.sign, width: 9000 } } }))
  assert.throws(
    () =>
      read({
        kit: { ...kit, budget: 9000 },
        layout: { ...scene.layout, items: [{ piece: 'custom', x: 1, z: 1, turn: 0 }] },
      }),
    /listed/,
  )
  const local = read({ kit: { ...kit, meters: 3 } })
  assert.equal(local.kit.meters, 2)
  assert.equal(local.placements[0].x, 1)
  assert.throws(() => read({ revision: 9 }), /revision/)
  for (const invalid of [
    'http://project.example/a',
    url + '?owner=X',
    url + '#invite=secret',
    url + '/review',
  ])
    assert.throws(() => read({}, invalid))
})

test('a slow or invalid provider leaves the original Three.js district available', async (t) => {
  const srv = createServer((req, res) => {
    assert.ok(!req.headers.authorization && !req.headers.cookie && !req.headers.referer)
    if (req.url.endsWith('/9')) return res.writeHead(302, { Location: '/private' }).end()
    if (req.url.endsWith('/7')) return
    res.setHeader('Content-Type', 'application/json')
    res.end(req.url.endsWith('/10') ? ' '.repeat(270000) : JSON.stringify(scene))
  }).listen(0, '127.0.0.1')
  await once(srv, 'listening')
  t.after(() => {
    srv.close()
    srv.closeAllConnections()
  })
  const endpoint = 'http://127.0.0.1:' + srv.address().port + '/v1/projects/market'
  const factories = Object.fromEntries(kit.pieces.map((p) => [p.id, () => new Group()]))
  const result = await loadDistrict(endpoint, kit)
  const group = plotGroup(Group, result.kit, result.layout, factories)
  for (const n of [7, 9, 10])
    await assert.rejects(loadDistrict(endpoint + '/revisions/' + n, kit, { timeout: 100 }))
  assert.equal(group.children.length, 8)
})

test('a normal Three.js game can put an interaction at a transformed exit', () => {
  const building = new Group(),
    door = new Group()
  building.position.set(4, 0, 0)
  building.add(door)
  door.position.set(2, 0, 1)
  const exit = linkZone(door, 'https://example.org/park/#station')
  assert.equal(exit.near(new Vector3(6, 0, 2)), true)
  assert.equal(exit.href, 'https://example.org/park/#station')
  building.position.x = -8
  assert.equal(exit.near(new Vector3(6, 0, 2)), false)
  assert.throws(() => linkZone(door, 'javascript:bad()'))
})
