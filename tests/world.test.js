import test from 'node:test'
import assert from 'node:assert/strict'
import { address, parseManifest } from '../browser/manifest.js'
import { aperture } from '../browser/projection.js'
import { world, local, through, arrive, atExit, wrap } from '../sdk/geometry.js'
const a = { x: 1, y: 0, z: 3, yaw: 0 },
  b = { x: 20, y: 2, z: 10, yaw: 1.28 }
const pose = { x: 1.3, y: 1.6, z: 4, yaw: -0.4, pitch: 0.2, fov: 72 }
test('a circle of rotated doorways preserves sightlines, camera height and handedness', () => {
  const p = through(pose, a, b)
  const q = through(p, b, a)
  for (const k in pose) assert.ok(Math.abs(q[k] - pose[k]) < 1e-9)
  assert.ok(Math.abs(local(p, b).x + 0.3) < 1e-8)
  assert.ok(Math.abs(wrap(p.yaw - pose.yaw - b.yaw - Math.PI)) < 1e-8)
  const crossing = { ...pose, z: 2.84 }
  assert.ok(atExit(crossing, a))
  assert.ok(!atExit({ ...crossing, x: 3 }, a))
  assert.ok(!atExit({ ...crossing, y: 3 }, a))
  assert.ok(!atExit(pose, a))
  const r = local(arrive(crossing, a, b), b)
  assert.ok(Math.abs(r.z - 0.16) < 1e-9 && Math.abs(r.y - 1.6) < 1e-9)
})
test('the browser clips a live opening from any angle, including at the threshold', () => {
  for (const yaw of [0, Math.PI, -1.2, 0.45]) {
    const d = { ...b, yaw }
    const p = { ...pose, ...world({ x: 0, y: 1.6, z: 5 }, d), yaw, pitch: 0 }
    assert.match(aperture(p, d, 1.6), /^polygon/)
    assert.equal(aperture({ ...p, yaw: yaw + Math.PI }, d, 1.6), null)
    const cut = aperture({ ...p, x: d.x, z: d.z }, d, 1.6)
    assert.match(cut, /100.000%/)
    assert.doesNotMatch(cut, /NaN|Infinity/)
  }
})
test('world URLs, runtime origins, entrances and spawn positions are validated', () => {
  const site = 'https://my.game/example/'
  const raw = {
    protocol: 'doorway/2',
    runtime: 'run/',
    name: 'Example',
    doors: [{ id: 'deck', href: 'https://bay.example/#pier' }],
  }
  const m = parseManifest(raw, site)
  assert.equal(m.runtime, site + 'run/')
  assert.equal(m.entrance, 'deck')
  for (const change of [
    { runtime: 'https://fake.example/secret' },
    { runtime: 'javascript:alert(1)' },
    { start: { x: NaN } },
    { doors: [{ id: 'bad door' }] },
    { doors: [{ id: 'a' }, { id: 'a' }] },
    { doors: [{ id: 'a', href: 'http://localhost:8000/' }] },
    { doors: [{ id: 'a', x: Infinity }] },
  ])
    assert.throws(() => parseManifest({ ...raw, ...change }, site))
  for (const url of ['file:///tmp/', 'data:,x', 'https://user:pass@somewhere/', 'http://game.org/'])
    assert.throws(() => address(url))
  assert.equal(address('http://localhost:8081/#arch').hash, '#arch')
})

test('plain links allow app fragments but still restrict schemes and destinations', () => {
  const base = 'https://play.example/'
  const parse = (href) =>
    parseManifest(
      {
        protocol: 'doorway/2',
        name: 'Bridge',
        runtime: './play/',
        doors: [{ id: 'app', mode: 'link', href }],
      },
      base,
    ).doors[0]
  assert.equal(parse('./?match=1#stage/2').href, base + '?match=1#stage/2')
  for (const link of [
    'javascript:alert(1)',
    'file:///tmp',
    'http://localhost:8084/',
    'https://a:b@game.example/',
  ])
    assert.throws(() => parse(link))
})
