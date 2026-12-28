import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { Repository } from '../repository.js'
import { service } from '../service.js'

test('a developer and an agent exchange only a scoped invitation and review the exact submitted revision', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'door-agent-'))
  const repo = new Repository(':memory:')
  let handler
  const srv = createServer((req, res) => handler.emit('request', req, res))
  srv.listen(0, '127.0.0.1')
  await once(srv, 'listening')
  const origin = 'http://127.0.0.1:' + srv.address().port
  handler = service({ repo, origin, allowLocal: true })
  t.after(async () => {
    srv.close()
    repo.close()
    await rm(dir, { recursive: true, force: true })
  })
  const cli = fileURLToPath(new URL('../../tools/workshop.mjs', import.meta.url))
  const run = async (args, invitation) => {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [cli, ...args], {
      cwd: dir,
      env: { PATH: process.env.PATH, WORKSHOP_ORIGIN: origin, DOOR_INVITE: invitation },
    })
    assert.doesNotMatch(stdout + stderr, /dw[oi]_[\w-]{43}/)
    return JSON.parse(stdout)
  }
  const created = await run(['create', 'owner'])
  const path = join(dir, created.privateKeyFile)
  assert.equal((await stat(path)).mode & 0o777, 0o600)
  await assert.rejects(run(['create', 'owner']), /exist/)
  const { inviteFile, scope } = await run(['invite', 'owner', 'layout'])
  assert.equal(scope, 'layout')
  const key = (await readFile(join(dir, inviteFile), 'utf8')).trim()
  await run(['pull', created.url, 'friend'])
  await assert.rejects(
    run(['propose', 'friend', 'Add a lamp'], key.replace(/\/p\/[^#]+/, '/p/xxxxxxxxxxxxxxxx')),
    /public URL/,
  )
  const file = join(dir, 'friend/layout.json')
  const layout = JSON.parse(await readFile(file, 'utf8'))
  layout.items.push({ piece: 'lantern', x: 3, z: 5, turn: 0 })
  await writeFile(file, JSON.stringify(layout))
  await assert.rejects(run(['propose', 'friend', 'Add a lamp'], key), /reserved/)
  layout.items.at(-1).x = 0
  await writeFile(file, JSON.stringify(layout))
  const { id, base } = await run(['propose', 'friend', 'Add a lamp'], key)
  assert.equal((await run(['review', 'owner'])).proposals[0].id, id)
  const change = await run(['review', 'owner', id])
  assert.deepEqual(change.layout, layout)
  assert.equal((await run(['publish', 'owner', id, String(base)])).revision, base + 1)
  assert.equal((await run(['restore', 'owner', String(base), String(base + 1)])).revision, base + 2)
  const first = await fetch(created.url + '/source').then((r) => r.json())
  await writeFile(join(dir, 'source.json'), JSON.stringify(first))
  const copy = await run(['create', 'second', 'source.json'])
  assert.notEqual(copy.url, created.url)
  assert.deepEqual((await fetch(copy.url + '/source').then((r) => r.json())).layout, first.layout)
  const info = await run(['archive', 'owner', 'market.ndjson'])
  assert.equal(info.versions, 3)
  assert.equal(info.revision, first.revision)
  const saved = await readFile(join(dir, info.file), 'utf8')
  assert.doesNotMatch(saved, /dwo_|dwi_|Add a lamp/)
  await assert.rejects(run(['archive', 'owner', info.file]), /exist/)
  const moved = await run(['import', 'moved', info.file])
  assert.notEqual(moved.url, created.url)
  assert.equal((await run(['review', 'moved'])).history.length, 3)
  assert.deepEqual((await fetch(moved.url + '/source').then((r) => r.json())).layout, first.layout)
  const { ownerKey } = JSON.parse(await readFile(join(dir, moved.privateKeyFile), 'utf8'))
  const project = moved.url.split('/').at(-1)
  const sign = { width: 1, height: 1, rgba: 'AQIDBA==' }
  const paint = repo.propose(project, ownerKey, { layout: first.layout, note: 'New sign', assets: { sign } })
  await run(['restore', 'moved', String(base + 1), String(base + 2)])
  const preview = await run(['merge', 'moved', paint.id])
  assert.deepEqual(preview.layout.items, layout.items)
  assert.deepEqual(preview.assets.sign, sign)
  await assert.rejects(run(['publish', 'moved', paint.id, String(preview.base)]), /stale/)
  await run(['publish', 'moved', paint.id, String(preview.base), preview.merge])
  assert.deepEqual(repo.read(project).assets.sign, sign)
  await writeFile(join(dir, 'partial.ndjson'), saved.slice(0, -43))
  await assert.rejects(run(['import', 'broken', 'partial.ndjson']), /history/i)
  await assert.rejects(stat(join(dir, 'broken')), { code: 'ENOENT' })
})

test('one-use creator links survive lost create and import replies without publishing a second copy', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'door-creator-'))
  const repo = new Repository(':memory:')
  const writes = []
  let provider,
    online = false,
    legacy = false
  const srv = createServer((req, res) => {
    assert.doesNotMatch(req.url, /dw[oci]_[\w-]+/)
    if (legacy && req.url === '/.well-known/door-workshop.json')
      return res.end(JSON.stringify({ protocol: 'door-workshop/1', origin }))
    if (req.method === 'POST') {
      writes.push(req.url)
      if (legacy) assert.equal(req.headers['door-owner-digest'], undefined)
      else {
        assert.match(req.headers['door-owner-digest'], /^[0-9a-f]{64}$/)
        // Disconnect only after the transaction has passed all server checks.
        const end = res.end
        res.end = function (...args) {
          if (this.statusCode === 201) return this.destroy()
          return end.apply(this, args)
        }
      }
    }
    if (req.url === '/v1/owned-project' && !online) return res.destroy()
    provider.emit('request', req, res)
  })
  srv.listen(0, '127.0.0.1')
  await once(srv, 'listening')
  const origin = 'http://127.0.0.1:' + srv.address().port
  provider = service({ repo, origin, adminKey: 'o'.repeat(32) })
  t.after(async () => {
    srv.close()
    repo.close()
    await rm(dir, { recursive: true, force: true })
  })
  const cli = fileURLToPath(new URL('../../tools/workshop.mjs', import.meta.url))
  const run = async (args, pass, settings = {}) => {
    const env = { PATH: process.env.PATH, ...settings }
    if (pass) env.DOOR_CREATOR_INVITE = origin + '/#create=' + pass.key
    try {
      const { stdout, stderr } = await promisify(execFile)(process.execPath, [cli, ...args], {
        cwd: dir,
        env,
      })
      assert.doesNotMatch(stdout + stderr, /dw[oci]_[\w-]{43}/)
      return JSON.parse(stdout)
    } catch (e) {
      assert.doesNotMatch(e.stderr ?? '', /dw[oci]_[\w-]{43}/)
      throw e
    }
  }
  const pass = repo.grant()
  await assert.rejects(
    run(['create', 'wrong'], pass, { WORKSHOP_ORIGIN: 'https://other.example' }),
    /original creator link/,
  )
  await assert.rejects(run(['create', 'mixed'], pass, { WORKSHOP_ADMIN_KEY: 'x'.repeat(32) }), /operator key/)
  await assert.rejects(run(['create', 'owner'], pass), /confirm publication.+recover/)
  assert.equal(repo.grants().length, 0)
  const staged = join(dir, 'owner', '.door-pending.json')
  assert.equal((await stat(staged)).mode & 0o777, 0o600)
  const saved = JSON.parse(await readFile(staged, 'utf8'))
  assert.equal(saved.host, origin)
  assert.match(saved.ownerKey, /^dwo_[\w-]{43}$/)
  assert.deepEqual(writes, ['/v1/projects'])
  online = true
  const owner = await run(['recover', 'owner'])
  assert.equal(JSON.parse(await readFile(join(dir, owner.privateKeyFile), 'utf8')).ownerKey, saved.ownerKey)
  await assert.rejects(stat(staged), { code: 'ENOENT' })
  await run(['archive', 'owner', 'releases.ndjson'])
  const other = await run(['import', 'copy', 'releases.ndjson'], repo.grant())
  assert.notEqual(other.url, owner.url)
  assert.deepEqual(writes, ['/v1/projects', '/v1/projects/import'])
  assert.equal((await run(['review', 'copy'])).history.length, 1)
  await assert.rejects(stat(join(dir, 'copy', '.door-pending.json')), { code: 'ENOENT' })
  legacy = true
  const old = await run(['create', 'older'], repo.grant())
  assert.ok(old.url.startsWith(origin + '/v1/projects/'))
  assert.equal((await run(['review', 'older'])).history.length, 1)
})
