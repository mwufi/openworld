import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Repository } from '../repository.js'
import { Problem } from '../validation.js'

const pngPixel = { width: 1, height: 1, rgba: '/38A/w==' }
function make(t, opts) {
  const repo = new Repository(':memory:', opts)
  t.after(() => repo.close())
  const { id, ownerKey: key, revision: base } = repo.create({ name: 'Harbor' })
  const initial = repo.read(id)
  const layout = { ...initial.layout, items: initial.layout.items.slice(1) }
  const draft = { layout, note: 'Clear the station', assets: { sign: pngPixel } }
  return { repo, id, key, base, initial, draft }
}
const error = (code) => (e) => e instanceof Problem && e.code === code

test('one friend can propose a district once, without publishing or seeing other drafts', (t) => {
  const { repo: r, id, key, base, initial, draft } = make(t)
  const invite = r.invite(id, key, { base })
  const stranger = r.create({})
  const proposed = r.propose(id, invite.key, draft)
  assert.deepEqual(r.propose(id, invite.key, draft), proposed)
  assert.throws(() => r.propose(id, invite.key, { ...draft, note: 'Another' }), error('used'))
  for (const bearer of [invite.key, stranger.ownerKey, '', undefined]) {
    for (const action of [
      () => r.invite(id, bearer, { base }),
      () => r.review(id, bearer),
      () => r.publish(id, bearer, proposed.id, { base }),
      () => r.rotate(id, bearer),
      () => r.remove(id, bearer),
      () => r.proposal(id, bearer, proposed.id),
      () => r.restore(id, bearer, { base, revision: 1 }),
      () => r.revoke(id, bearer, invite.id),
      () => r.decline(id, bearer, proposed.id),
    ])
      assert.throws(action, error('permission'))
  }
  assert.deepEqual(r.read(id), initial)
  assert.throws(() => r.read(id, base + 1), error('missing'))
  const queue = r.review(id, key)
  assert.equal(queue.proposals.length, 1)
  assert.ok(!JSON.stringify(queue).includes(invite.key))
  assert.deepEqual(r.proposal(id, key, proposed.id).assets, draft.assets)
  r.revoke(id, key, invite.id)
  assert.equal(r.review(id, key).proposals.length, 0)
  assert.throws(() => r.propose(id, invite.key, draft), error('permission'))
})

test('publishing is atomic and retries and rollbacks preserve the full revision history', (t) => {
  const { repo: r, id, key, base, initial, draft } = make(t)
  const a = r.propose(id, key, draft)
  const b = r.propose(id, key, { ...draft, note: 'Another' })
  assert.deepEqual(r.publish(id, key, a.id, { base }), { revision: base + 1 })
  const next = r.read(id)
  assert.equal(next.layout.base, next.kit.revision)
  assert.equal(next.revision, base + 1)
  assert.deepEqual(next.layout.items, draft.layout.items)
  assert.deepEqual(next.assets, draft.assets)
  assert.deepEqual(r.read(id, base), initial)
  assert.throws(() => r.publish(id, key, b.id, { base }), error('stale'))
  assert.throws(() => r.publish(id, key, b.id, { base: base + 1 }), error('stale'))
  assert.throws(() => r.propose(id, key, draft), error('stale'))
  assert.throws(() => r.restore(id, key, { base, revision: base }), error('stale'))
  assert.deepEqual(r.restore(id, key, { base: base + 1, revision: base }), { revision: base + 2 })
  assert.deepEqual(r.publish(id, key, a.id, { base }), { revision: base + 1 })
  assert.deepEqual(r.read(id).assets, {})
  assert.deepEqual(r.read(id).layout.items, initial.layout.items)
  assert.deepEqual(
    r.review(id, key).history.map((i) => i.revision),
    [base + 2, base + 1, base],
  )
  assert.deepEqual(r.read(id, base + 1), next)
  assert.equal(r.review(id, key).proposals.length, 1)
  r.decline(id, key, b.id)
  assert.equal(r.review(id, key).proposals.length, 0)
})

test('instructions, URLs, unknown slots, invalid pixels and blocked paths never consume an invite', (t) => {
  const { repo: r, id, key, base, draft, initial } = make(t)
  const invite = r.invite(id, key, { base })
  const submit = (changes) => r.propose(id, invite.key, { ...draft, ...changes })
  for (const failed of [
    { script: 'run()' },
    { assets: { x: pngPixel } },
    { assets: { sign: 'https://example.org/image' } },
    { assets: { sign: { ...pngPixel, rgba: '/////w' } } },
    { assets: { sign: { ...pngPixel, width: 129 } } },
    { assets: { sign: { ...pngPixel, src: 'https://example.org' } } },
    { layout: { ...draft.layout, kit: 'different' } },
    { layout: { ...draft.layout, items: [{ piece: 'door', x: 1, z: 1, turn: 1 }] } },
    { note: 'line\nline' },
    { note: 'a'.repeat(101) },
  ])
    assert.throws(
      () => submit(failed),
      (e) => e instanceof Problem && e.status < 500,
    )
  const items = Array.from({ length: 7 }, (_, x) => ({ piece: 'lantern', x, z: 3, turn: 0 }))
  assert.throws(() => submit({ layout: { ...draft.layout, items } }), error('blocked'))
  assert.ok(submit({}).id)
  assert.throws(
    () => r.create({ kit: { ...initial.kit, script: 'x' }, layout: initial.layout }),
    error('fields'),
  )
  assert.throws(
    () => r.create({ kit: { ...initial.kit, textures: ['a', 'a'] }, layout: initial.layout }),
    error('textures'),
  )
  assert.throws(
    () =>
      r.create({
        kit: { ...initial.kit, pieces: [{ ...initial.kit.pieces[0], url: 'x' }] },
        layout: { ...initial.layout, items: [] },
      }),
    error('fields'),
  )
})

test('keys expire, rotate and scope to a single project. Drafts expire after seven days', (t) => {
  let now = 1_000
  const { repo: r, id, key, base, draft } = make(t, { now: () => now })
  const token = r.invite(id, key, { base })
  const other = r.create({})
  assert.throws(() => r.propose(other.id, token.key, draft), error('permission'))
  now = token.expires
  assert.throws(() => r.propose(id, token.key, draft), error('permission'))
  const fresh = r.invite(id, key, { base })
  const replacement = r.rotate(id, key).ownerKey
  for (const k of [fresh.key, token.key, key]) assert.throws(() => r.access(id, k), error('permission'))
  r.propose(id, replacement, draft)
  now += 7 * 24 * 3600 * 1000
  r.prune()
  assert.equal(r.review(id, replacement).proposals.length, 0)
  r.remove(id, replacement)
  assert.throws(() => r.read(id, base), error('missing'))
  assert.throws(() => r.remove('market', '', true), error('permission'))
})

test('capacity failures leave the current version intact', (t) => {
  const { repo: r, id, key, base, draft, initial } = make(t, { maxProjects: 1, maxRevisions: 1 })
  assert.throws(() => r.create({}), error('limit'))
  const a = r.propose(id, key, draft)
  assert.throws(() => r.publish(id, key, a.id, { base }), error('limit'))
  assert.deepEqual(r.read(id), initial)
  assert.equal(r.review(id, key).proposals.length, 1)
})

test('an exported snapshot is sufficient to move to a new provider', (t) => {
  const { repo: r, id, key, draft, base } = make(t)
  r.publish(id, key, r.propose(id, key, draft).id, { base })
  const { kit, layout, assets, name } = r.read(id)
  const dir = mkdtempSync(join(tmpdir(), 'door-repo-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, 'test.sqlite')
  const second = new Repository(path)
  const copy = second.create({ kit, layout, assets, name })
  const token = second.invite(copy.id, copy.ownerKey, { base: kit.revision })
  second.close()
  const db = readFileSync(path)
  assert.ok(!db.includes(copy.ownerKey) && !db.includes(token.key))
  const reopened = new Repository(path)
  t.after(() => reopened.close())
  assert.deepEqual(reopened.read(copy.id).assets, assets)
  assert.deepEqual(reopened.read(copy.id).layout, layout)
  assert.equal(reopened.access(copy.id, copy.ownerKey).role, 'owner')
  assert.equal(reopened.access(copy.id, token.key).role, 'contributor')
})

test('a one-slot invite can replace or clear only that texture, even with a full checkout', (t) => {
  const { repo, initial, draft, base } = make(t)
  const kit = { ...initial.kit, textures: ['sign', 'flag'] }
  const { layout } = initial
  const art = { sign: pngPixel, flag: pngPixel }
  const { id, ownerKey } = repo.create({ kit, layout, assets: art })
  for (const scope of [null, {}, 'texture', 'texture:roof', 'texture:*', 'owner'])
    assert.throws(() => repo.invite(id, ownerKey, { base, scope }), error('scope'))
  const invite = (scope) => repo.invite(id, ownerKey, { base, scope }).key
  const sign = invite('texture:sign')
  assert.equal(repo.access(id, sign).scope, 'texture:sign')
  const arrange = invite('layout')
  assert.throws(() => repo.propose(id, sign, draft), error('scope'))
  const proposal = { layout, note: 'Remove my artwork' }
  assert.throws(() => repo.propose(id, sign, { ...proposal, assets: { flag: null } }), error('scope'))
  assert.throws(() => repo.propose(id, arrange, { ...draft, assets: { sign: null } }), error('scope'))
  const first = repo.propose(id, arrange, { ...draft, assets: { ...art } })
  const second = repo.propose(id, sign, { ...proposal, assets: { ...art, sign: null } })
  assert.equal(repo.proposal(id, ownerKey, first.id).scope, 'layout')
  assert.equal(repo.proposal(id, ownerKey, second.id).scope, 'texture:sign')
  repo.publish(id, ownerKey, second.id, { base })
  assert.deepEqual(repo.read(id).assets, { flag: pngPixel })
  assert.deepEqual(repo.read(id).layout.items, layout.items)
  assert.throws(() => repo.publish(id, ownerKey, first.id, { base }), error('stale'))
})

test('a failed creation leaves a link usable until it expires', (t) => {
  let now = 0
  const { repo, id, key } = make(t, { now: () => now, maxProjects: 1 })
  const a = repo.grant()
  assert.throws(() => repo.create({}, false, a.key), error('limit'))
  assert.equal(repo.creator(a.key).id, a.id)
  repo.remove(id, key)
  const created = repo.create({}, false, a.key)
  assert.ok(created.ownerKey)
  assert.throws(() => repo.create({}, false, a.key), error('creator'))
  const b = repo.grant()
  now = b.expires
  assert.throws(() => repo.creator(b.key), error('creator'))
  assert.deepEqual(repo.grants(), [])
})
