import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile, spawnSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'
import { Repository } from '../repository.js'

function restore(dir, input) {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../restore.js', import.meta.url))], {
    env: { ...process.env, DOOR_DATA: dir },
    input,
    encoding: 'utf8',
    timeout: 10000,
  })
  if (result.error) throw result.error
  return result
}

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
  const creator = repo.grant()
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [fileURLToPath(new URL('../backup.js', import.meta.url))],
    { env: { ...process.env, DOOR_DATA: dir }, encoding: 'buffer' },
  )
  assert.ok(!stdout.includes(ownerKey) && !stdout.includes(key) && !stdout.includes(creator.key))
  assert.ok(!(await readdir(dir)).some((name) => name.startsWith('backup-')))
  const result = restore(dest, stdout)
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(await readdir(dest), ['workshop.sqlite'])
  const file = join(dest, 'workshop.sqlite')
  assert.deepEqual(await readFile(file), stdout)
  if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o777, 0o600)
  const restored = new Repository(file)
  try {
    assert.equal(restored.creator(creator.key).id, creator.id)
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

test('restore leaves an existing database and SQLite sidecars untouched', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'door-existing-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const source = join(dir, 'source.sqlite')
  new Repository(source).close()
  const bytes = await readFile(source)
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const dest = join(dir, 'target' + suffix)
    const name = 'workshop.sqlite' + suffix
    await mkdir(dest)
    await writeFile(join(dest, name), 'original')
    const result = restore(dest, bytes)
    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stderr, /already exists/)
    assert.deepEqual(await readdir(dest), [name])
    assert.equal(await readFile(join(dest, name), 'utf8'), 'original')
  }
})

test('restore discards incomplete, unrelated and inconsistent snapshots so a retry works', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'door-retry-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const dest = join(dir, 'target')
  const source = join(dir, 'source.sqlite')
  const other = join(dir, 'other.sqlite')
  const db = new DatabaseSync(other)
  db.exec('CREATE TABLE unrelated (id INTEGER)')
  db.close()
  const repo = new Repository(source)
  repo.close()
  const bytes = await readFile(source)
  const damaged = new DatabaseSync(source)
  damaged.exec('UPDATE projects SET head=head+1')
  damaged.close()
  for (const input of [
    Buffer.alloc(0),
    Buffer.from('incomplete backup'),
    bytes.subarray(0, -1),
    await readFile(other),
    await readFile(source),
  ]) {
    const result = restore(dest, input)
    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stderr, /Workshop restore failed/)
    assert.deepEqual(await readdir(dest), [])
  }
  const result = restore(dest, bytes)
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(await readFile(join(dest, 'workshop.sqlite')), bytes)
})
