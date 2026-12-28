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
})
