import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { Repository } from '../repository.js'

test('a live backup restores history, owner access, artwork and private proposals on a clean provider', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'door-backup-'))
  const path = join(dir, 'workshop.sqlite')
  const repo = new Repository(path)
  const dest = join(dir, 'another')
  await mkdir(dest)
  t.after(async () => {
    repo.close()
    await rm(dir, { recursive: true, force: true })
  })
  const { id, ownerKey, revision: base } = repo.create({})
  const { layout } = repo.read(id)
  const assets = { sign: { width: 1, height: 1, rgba: '/////w==' } }
  const a = repo.propose(id, ownerKey, { layout, assets, note: 'First submission' })
  repo.publish(id, ownerKey, a.id, { base })
  const { key } = repo.invite(id, ownerKey, { base: base + 1, scope: 'layout' })
  const b = repo.propose(id, key, {
    layout: { ...layout, base: base + 1, items: [] },
    note: 'Second submission',
  })
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [fileURLToPath(new URL('../backup.js', import.meta.url))],
    { env: { ...process.env, DOOR_DATA: dir }, encoding: 'buffer' },
  )
  assert.ok(!stdout.includes(ownerKey) && !stdout.includes(key))
  assert.ok(!(await readdir(dir)).some((name) => name.startsWith('backup-')))
  await writeFile(join(dest, 'workshop.sqlite'), stdout)
  const restored = new Repository(join(dest, 'workshop.sqlite'))
  try {
    assert.deepEqual(restored.read(id, base), repo.read(id, base))
    assert.deepEqual(restored.read(id).assets, assets)
    assert.deepEqual(restored.review(id, ownerKey), repo.review(id, ownerKey))
    assert.equal(restored.proposal(id, ownerKey, b.id).scope, 'layout')
    restored.publish(id, ownerKey, b.id, { base: base + 1 })
    assert.equal(restored.read(id).revision, base + 2)
    assert.equal(repo.read(id).revision, base + 1)
  } finally {
    restored.close()
  }
})
