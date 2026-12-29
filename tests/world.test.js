import test from 'node:test'
import assert from 'node:assert/strict'
import { address, parseManifest } from '../browser/manifest.js'
import { aperture, nearPlane, portalViews } from '../browser/projection.js'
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
    assert.equal(cut, 'inset(0)')
    assert.doesNotMatch(cut, /NaN|Infinity/)
  }
})
test('the near plane of a preview hides the wall but nothing seen through the door', () => {
  for (const [x, z, yaw] of [
    [0, -6, 0],
    [3, -5, 0.4],
    [-2, -1, -0.5],
  ]) {
    const eye = { ...world({ x, y: 1.6, z }, b), yaw: b.yaw + Math.PI + yaw, pitch: -0.1, fov: 70 }
    const near = nearPlane(eye, b)
    const depth = (p) => {
      const q = world(p, b)
      const flat = -(q.x - eye.x) * Math.sin(eye.yaw) - (q.z - eye.z) * Math.cos(eye.yaw)
      return flat * Math.cos(eye.pitch) + (q.y - eye.y) * Math.sin(eye.pitch)
    }
    for (const px of [-1.8, 0, 1.8])
      for (const py of [0, 2, 4.9]) assert.ok(near === 0.05 || depth({ x: px, y: py, z: 0 }) >= near - 1e-9)
  }
  const straight = { ...world({ x: 0, y: 1.6, z: -6 }, b), yaw: b.yaw + Math.PI, pitch: 0, fov: 70 }
  assert.ok(Math.abs(nearPlane(straight, b) - 6) < 1e-9)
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
  assert.equal(parseManifest({ ...raw, runtime: undefined }, site).runtime, site)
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

test('static views reuse masks, ignore distant exits and still allow backing out', () => {
  const views = portalViews()
  const near = { ...a, href: 'https://near.example/' }
  const far = { ...near, z: -40 }
  const gates = [far, near, { ...near, z: 10, yaw: Math.PI }, { ...a, z: 2 }]
  const camera = { ...pose, yaw: 0, pitch: 0 }
  const first = views(camera, gates, 1.6)
  assert.deepEqual(
    first.map((v) => v.d),
    [near],
  )
  assert.ok(first[0].clip)
  assert.equal(views({ ...camera }, gates, 1.6), first)
  assert.notEqual(views(camera, gates, 0.7), first)
  camera.yaw = Math.PI
  const turned = views(camera, gates, 0.7)
  assert.equal(turned[0].d, near)
  assert.equal(turned[0].clip, null)
  assert.ok(turned[1].clip)
  assert.deepEqual(views(camera, [], 0.7), [])
})

test('pasting the well-known manifest still resolves the game runtime from the site root', () => {
  const url = 'https://world.example/demo/.well-known/door.json#lobby'
  assert.equal(address(url).href, 'https://world.example/demo/#lobby')
  const info = parseManifest({ protocol: 'doorway/2', runtime: './play/', name: 'Club' }, url)
  assert.equal(info.runtime, 'https://world.example/demo/play/')
  assert.equal(info.canonical, 'https://world.example/demo/')
  assert.equal(address('https://world.example/other.json').pathname, '/other.json')
})
