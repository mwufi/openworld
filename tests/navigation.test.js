import test from 'node:test'
import assert from 'node:assert/strict'
import { resolvedDoors, onward, geometryOf } from '../browser/navigation.js'
import { Player } from '../browser/player.js'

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
