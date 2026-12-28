import test from 'node:test'
import assert from 'node:assert/strict'
import { Repository } from '../repository.js'

const red = { width: 1, height: 1, rgba: '/wAA/w==' }
const blue = { width: 1, height: 1, rgba: 'AAD//w==' }
const lamp = (x, z) => ({ piece: 'lantern', x, z, turn: 0 })
const code = (value) => (error) => error.code === value
function setup(t, custom) {
  const r = new Repository(':memory:')
  t.after(() => r.close())
  const { id, ownerKey: key, revision: base } = r.create(custom?.(r.read('market')) ?? {})
  const { layout, kit } = r.read(id)
  const invite = (scope) => r.invite(id, key, { base, scope }).key
  const propose = (items, sign, by = key) =>
    r.propose(id, by, { layout: { ...layout, items }, note: 'Draft', assets: sign ? { sign } : {} }).id
  const approve = (change, version = base, merge) => r.publish(id, key, change, { base: version, merge })
  const preview = (change) => r.previewMerge(id, key, change)
  const live = () => r.read(id)
  return { r, id, key, base, layout, kit, items: layout.items, propose, approve, invite, preview, live }
}

test('the owner can inspect two scoped edits together and publish exactly the preview once', (t) => {
  const { r, id, key, items, invite, propose, approve, base, preview, live } = setup(t)
  const place = propose(items.slice(1), null, invite('layout'))
  const friend = invite('texture:sign')
  const paint = propose(items, blue, friend)
  assert.throws(() => preview(paint), code('base'))
  approve(place)
  const next = preview(paint)
  assert.equal(next.from, base)
  assert.equal(next.base, base + 1)
  assert.equal(next.scope, 'texture:sign')
  assert.deepEqual(next.layout, live().layout)
  assert.deepEqual(next.assets.sign, blue)
  assert.deepEqual(live().assets, {})
  assert.deepEqual(r.proposal(id, key, paint).layout.items, items)
  assert.throws(() => r.previewMerge(id, friend, paint), code('permission'))
  assert.throws(() => approve(paint, base + 1), code('stale'))
  assert.throws(() => approve(paint, base + 1, 'a'.repeat(64)), code('merge'))
  assert.deepEqual(approve(paint, base + 1, next.merge), { revision: base + 2 })
  assert.deepEqual(approve(paint, base + 1, next.merge), { revision: base + 2 })
  assert.deepEqual(live().layout.items, items.slice(1))
  assert.deepEqual(live().assets.sign, blue)
  assert.equal(r.review(id, key).proposals.length, 0)
})

test('a later release invalidates the reviewed combination even when another merge is legal', (t) => {
  const { r, id, key, layout, items, propose, approve, base, preview, live } = setup(t)
  const a = propose(items.slice(1)),
    b = propose(items.slice(0, -1))
  approve(a)
  const old = preview(b)
  assert.deepEqual(old.layout.items, items.slice(1, -1))
  const current = live()
  const c = r.propose(id, key, { layout: current.layout, note: 'new sign', assets: { sign: red } }).id
  approve(c, base + 1)
  assert.throws(() => approve(b, base + 1, old.merge), code('stale'))
  assert.throws(() => approve(b, base + 2, old.merge), code('merge'))
  const next = preview(b)
  assert.deepEqual(next.assets.sign, red)
  assert.deepEqual(next.layout.items, layout.items.slice(1, -1))
  assert.notEqual(next.merge, old.merge)
})

test('offline files combine only for an owner and can never revive an earlier texture', (t) => {
  const { r, id, key, layout, items, propose, approve, base, invite, live } = setup(t, () => ({
    assets: { sign: blue },
  }))
  const data = {
    layout: { ...layout, items: items.slice(1) },
    note: 'remove noodles',
    assets: { sign: blue },
  }
  assert.throws(() => r.propose(id, invite('layout'), { ...data, mergeOnto: base }), code('permission'))
  approve(propose(items, red))
  assert.throws(() => r.propose(id, key, data), code('stale'))
  const next = r.propose(id, key, { ...data, mergeOnto: base + 1 })
  assert.equal(next.base, base + 1)
  assert.deepEqual(r.proposal(id, key, next.id).assets.sign, red)
  assert.deepEqual(live().layout.items, items)
  approve(next.id, next.base)
  assert.deepEqual(live().layout.items, items.slice(1))
  assert.deepEqual(live().assets.sign, red)
})

test('moving the same stall, using the second cell of a new stall or replacing a sign twice conflicts', (t) => {
  const { items, propose, approve, preview } = setup(t)
  const a = propose([{ ...items[0], z: 0 }, ...items.slice(1)], red)
  const b = propose([{ ...items[0], z: 2 }, ...items.slice(1)])
  const c = propose([...items, lamp(1, 0)])
  const d = propose(items, blue)
  const e = propose(items, red)
  approve(a)
  for (const id of [b, c, d]) assert.throws(() => preview(id), code('conflict'))
  assert.throws(() => preview(e), code('unchanged'))
})

test('disjoint pieces can still overspend or block the route', (t) => {
  for (const budget of [4, 7]) {
    const { propose, approve, preview } = setup(t, ({ kit, layout }) => ({
      kit: { ...kit, budget, pieces: [{ id: 'lantern', width: 1, depth: 1, cost: 1 }] },
      layout: { ...layout, items: [] },
    }))
    const a = propose([0, 1, 2].map((x) => lamp(x, 3)))
    const b = propose([3, 4, 5, 6].map((x) => lamp(x, 3)))
    approve(a)
    assert.throws(() => preview(b), code(budget === 4 ? 'budget' : 'blocked'))
  }
})
