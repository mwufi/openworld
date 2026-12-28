import test from 'node:test'
import assert from 'node:assert/strict'
import { resolvedDoors, onward, geometryOf, previewEye } from '../browser/navigation.js'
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
