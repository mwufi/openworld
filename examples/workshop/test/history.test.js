import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { Repository } from '../repository.js'
import { exportHistory, parseHistory } from '../history.js'

function archive(t) {
  const r = new Repository(':memory:')
  t.after(() => r.close())
  const { id, ownerKey: key, revision: base } = r.create({ name: 'Lantern 市場' })
  const { layout } = r.read(id)
  const change = r.propose(id, key, { layout: { ...layout, items: [] }, note: 'For review' })
  r.publish(id, key, change.id, { base })
  r.restore(id, key, { base: base + 1, revision: base })
  const { records } = exportHistory(r, id, key)
  return { r, id, key, base, records }
}
function serialize(parts) {
  const data = parts.map((p) => JSON.stringify(p) + '\n').join('')
  const sha256 = createHash('sha256').update(data).digest('hex')
  return Buffer.from(data + JSON.stringify({ sha256 }) + '\n')
}

test('one-byte reads, concurrent publishing and an insert failure keep history atomic', async (t) => {
  const { r, id, key, base, records } = archive(t)
  r.restore(id, key, { base: base + 2, revision: base + 1 })
  const b = Buffer.from([...records].join(''))
  const data = await parseHistory(Array.from(b, (byte) => Buffer.from([byte])))
  assert.equal(data.name, 'Lantern 市場')
  assert.equal(data.rows.length, 3)
  assert.equal(data.rows.at(-1).revision, base + 2)
  const pass = r.grant()
  const invalid = { ...data, rows: [...data.rows, data.rows[0]] }
  assert.throws(() => r.insert(invalid, pass.key), /UNIQUE/)
  assert.equal(r.one('SELECT count(*) AS count FROM projects').count, 2)
  assert.equal(r.creator(pass.key).id, pass.id)
  const moved = r.insert(data, pass.key)
  assert.equal(r.read(moved.id).revision, base + 2)
  assert.equal(r.read(id).revision, base + 3)
})

test('claiming a key during an upload rolls back the import and leaves its creator link usable', async (t) => {
  const { r, id, key, records } = archive(t)
  const next = 'dwo_' + randomBytes(32).toString('base64url')
  const hash = createHash('sha256').update(next).digest('hex')
  const pass = r.grant()
  r.checkOwnerDigest(hash)
  const data = await parseHistory([Buffer.from([...records].join(''))])
  r.rotate(id, key, { nextOwnerDigest: hash })
  assert.throws(() => r.insert(data, pass.key, false, hash), (error) => error.status === 409)
  assert.equal(r.ownedProject(next).id, id)
  assert.equal(r.creator(pass.key).id, pass.id)
  assert.equal(r.one('SELECT count(*) AS n FROM projects').n, 2)
})

test('even a checksummed archive must pass game rules, art checks, rollback checks and capacity limits', async (t) => {
  const { records } = archive(t)
  const parts = [...records].slice(0, -1).map((line) => JSON.parse(line))
  await assert.rejects(parseHistory([serialize(parts)], 2), /release limit/)
  for (const mutate of [
    (p) => p.splice(2, 1),
    (p) => (p[1].ownerKey = 'do not import'),
    (p) => (p[1].restoredFrom = p[3].revision),
    (p) => (p[3].restoredFrom = p[2].revision),
    (p) => p[2].kit.budget++,
    (p) => (p[2].id = 'zzzzzzzzzzzzzzzz'),
    (p) => (p[1].published = -1),
    (p) => (p[2].assets.sign = { width: 1, height: 1, rgba: '123' }),
    (p) => p[2].layout.items.push({ piece: 'lantern', x: 3, z: 5, turn: 0 }),
  ]) {
    const changed = structuredClone(parts)
    mutate(changed)
    await assert.rejects(parseHistory([serialize(changed)]), (error) => [400, 422].includes(error.status))
  }
})
