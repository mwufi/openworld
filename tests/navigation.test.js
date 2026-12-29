import test from 'node:test'
import assert from 'node:assert/strict'
import { Navigation, resolvedDoors, onward, geometryOf, previewEye, walkedThrough, againstDoor } from '../browser/navigation.js'
import { Player } from '../browser/player.js'

test('preview motion stays on this side of the threshold and stops with the player', () => {
  const gate = { x: 1, y: 0, z: 2, yaw: Math.PI / 2 }
  const pose = Object.freeze({ x: 5, y: 1.6, z: 2.8, yaw: 1.2, fov: 62, pitch: 0.1 })
  const before = { ...pose, x: 6, z: 3 }
  const eye = previewEye(pose, before, gate, 2)
  assert.equal(eye.x, 3)
  assert.ok(Math.abs(eye.z - pose.z) < 1e-8)
  assert.equal(eye.yaw, pose.yaw)
  assert.equal(previewEye(pose, before, gate, 1).x, 4)
  assert.equal(previewEye(pose, before, gate, 0), pose)
  assert.equal(previewEye(pose, { ...before, x: 4 }, gate, 2), pose)
  assert.equal(previewEye(pose, { ...before, x: 25 }, gate, 2), pose)
  assert.equal(previewEye(pose, null, gate, 2), pose)
  assert.equal(previewEye(pose, { ...before, x: 7.4 }, gate, 2).x, 1.04)
})

test('walking through a door is read from two reported positions', () => {
  const gate = { id: 'west', x: 1, y: 2, z: 5, yaw: Math.PI / 2 }
  const at = (x, side = 0, height = 1.6) => ({ x, y: 2 + height, z: 5 + side, yaw: 0, pitch: 0, fov: 62 })
  const walk = (a, b) => walkedThrough([gate], a, b)
  assert.equal(walk(at(1.1), at(0.95)).gate, gate)
  assert.ok(Math.abs(walk(at(1.1), at(0.95)).pose.x - 0.95) < 1e-9)
  // A fast step past the threshold still counts and lands close behind it.
  assert.ok(Math.abs(walk(at(2), at(-0.4)).pose.x - 0.35) < 1e-9)
  assert.ok(walk(at(1.1, 0, 2.4), at(0.9, 0, 2.4)))
  assert.equal(walk(at(1.4), at(1.1)), undefined, 'short of the door')
  assert.equal(walk(at(0.9), at(1.1)), undefined, 'from behind')
  assert.equal(walk(at(0.9), at(0.8)), undefined, 'already behind')
  assert.equal(walk(at(1.1, 2), at(0.9, 2)), undefined, 'beside the arch')
  assert.ok(walk(at(1.1, 0, 4.6), at(0.9, 0, 4.6)), 'a tall player under the top of the arch')
  assert.equal(walk(at(1.1, 1.5, 4.2), at(0.9, 1.5, 4.2)), undefined, 'outside the curve')
  assert.equal(walk(at(1.1, 0, 4.8), at(0.9, 0, 4.8)), undefined, 'over the top')
  assert.equal(walk(at(3), at(-3)), undefined, 'a teleport')
})

test('a game that only sends frames is held at a closed door and let through an open one', () => {
  const gate = { id: 'exit', x: 0, y: 0, z: 0, yaw: 0, target: { id: 'in', x: 9, y: 0, z: 0, yaw: 0 } }
  const nav = Object.create(Navigation.prototype)
  const sent = []
  const peer = { canonical: 'https://a.example/', activate: (pose) => sent.push({ ...pose }) }
  const next = { canonical: 'https://b.example/', phase: 'preview', painted: false }
  const start = { x: 0, y: 1.6, z: 0.05, yaw: 0, pitch: 0, fov: 62 }
  const visits = []
  Object.assign(nav, {
    current: peer,
    pose: { ...start },
    gates: [gate],
    trail: [],
    moving: true,
    ui: { paused: () => false },
    controls: { configure() {} },
    player: { view: () => ({}) },
    snapshot() {},
    activate: (...args) => visits.push(args),
  })
  gate.peer = next
  nav.present(peer, { ...start, z: -0.02 })
  assert.equal(visits.length, 0)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].z, 0.25)
  assert.equal(nav.pose.z, 0.25)
  // Holding W no longer pushes them through, but backing away works.
  const press = (forward, side = 0) => nav.resist({ forward, side, lift: 1 })
  assert.deepEqual(press(1), { forward: 0, side: 0, lift: 1 })
  assert.equal(press(-1).forward, -1)
  next.painted = true
  assert.equal(press(1).forward, 1, 'an open door lets them walk on')
  next.painted = false
  nav.present(peer, { ...start, z: -0.02 })
  nav.pose.z = 0.7
  assert.equal(press(1).forward, 1, 'stepping away ends the hold')
  next.painted = true
  nav.moving = false
  nav.present(peer, { ...start, z: -0.02 })
  assert.equal(visits.length, 0, 'a game cannot send an idle player away')
  nav.moving = true
  nav.present(peer, { ...start, z: -0.02 })
  assert.equal(visits[0][0], next)
  assert.equal(visits[0][2].href, 'https://b.example/#in')
})

test('a closed door stops movement into it at any angle and allows sliding along it', () => {
  const gate = { yaw: 2 }
  for (const angle of [-1.2, -0.6, 0.6, 1.2, 3]) {
    const yaw = gate.yaw + angle
    const { forward, side } = againstDoor({ forward: 1, side: 0 }, yaw, gate)
    const push = forward * Math.cos(angle) + side * Math.sin(angle)
    const along = forward * Math.sin(angle) - side * Math.cos(angle)
    if (angle === 3) assert.equal(forward, 1, 'facing away')
    else assert.ok(Math.abs(push) < 1e-9)
    if (angle !== 3) assert.ok(Math.abs(along - Math.sin(angle)) < 1e-9)
  }
  assert.deepEqual(againstDoor({ forward: 1, side: 0 }, 2.1, gate), { forward: 0, side: 0 })
})

test('return gates never change the manifest or disclose other games and frames', () => {
  const source = 'https://a.example/'
  const gate = Object.freeze({ id: 'east', href: 'https://b.example/#west', x: 2, y: 0, z: 2, yaw: 0 })
  const spec = Object.freeze({ id: 'west', href: 'https://c.example/', x: 3, y: 1, z: 0, yaw: 1 })
  const trail = onward([], gate, source, spec)
  const [back] = resolvedDoors([spec], trail)
  assert.equal(back.href, source + '#east')
  assert.deepEqual(onward(trail, back, 'https://b.example/', gate), [])
  assert.equal(resolvedDoors([spec], [])[0].href, spec.href)
  const [out] = resolvedDoors([gate], [])
  out.peer = { frame: () => {} }
  out.target = { ...spec }
  assert.deepEqual(structuredClone(geometryOf([out, back])), [
    { id: 'east', x: 2, y: 0, z: 2, yaw: 0 },
    { id: 'west', x: 3, y: 1, z: 0, yaw: 1 },
  ])
})

test('guest saves and keepsakes respect game origins, permissions and versions', async (t) => {
  const memory = new Map()
  globalThis.localStorage = { getItem: (k) => memory.get(k), setItem: (k, v) => memory.set(k, v) }
  t.after(() => delete globalThis.localStorage)
  const a = { origin: 'https://a.example' },
    b = { origin: 'https://b.example' }
  const p = new Player()
  p.reward = () => {}
  const star = { id: 'star', name: 'Star', world: b.origin, verified: true }
  const first = await p.request(a, 'collect', star)
  assert.equal(first.verified, false)
  assert.equal(first.world, a.origin)
  assert.equal(p.view(b).bag.length, 0)
  assert.equal(p.view(a).bag.length, 1)
  await assert.rejects(p.request(b, 'inventory'), /permission/)
  p.setPermissions(b.origin, ['profile', 'inventory'])
  assert.equal(p.view(b).bag.length, 1)
  assert.deepEqual(p.view(b).player, p.profile)
  await p.request(a, 'save', { data: { level: 2 }, version: 0 })
  assert.deepEqual(await p.request(b, 'load'), { version: 0, data: null })
  await assert.rejects(p.request(a, 'save', { data: {}, version: 0 }), /newer/)
  assert.equal((await new Player().request(a, 'load')).data.level, 2)
  p.setPermissions(b.origin, [])
  assert.equal(p.view(b).player, null)
  await assert.rejects(p.request(b, 'ticket'), /Sign in/)
})

test('a bookmark written before a storage event cannot restore revoked guest access', (t) => {
  const memory = new Map()
  globalThis.localStorage = { getItem: (k) => memory.get(k), setItem: (k, v) => memory.set(k, v) }
  t.after(() => delete globalThis.localStorage)
  const game = { origin: 'https://a.example', name: 'A' }
  const first = new Player()
  first.setPermissions(game.origin, ['profile'])
  const stale = new Player()
  let reviews = 0
  stale.externalAccess = () => reviews++
  first.setPermissions(game.origin, [])
  stale.bookmark(game, game.origin)
  assert.equal(stale.view(game).player, null)
  assert.equal(new Player().view(game).player, null)
  stale.refreshGuestAccess(stale.key)
  assert.equal(reviews, 1)
  first.setPermissions('https://b.example', ['profile'])
  stale.setPermissions(game.origin, ['inventory'])
  assert.deepEqual(new Player().permitted('https://b.example'), ['profile'])
})
