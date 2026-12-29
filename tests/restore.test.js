import test from 'node:test'
import assert from 'node:assert/strict'
import { isRestore, restore } from '../deploy/restore.js'

const now = Date.parse('2026-12-29T12:00:00Z')
const day = 24 * 60 * 60 * 1000
function call(body, key = 'k'.repeat(64), broken) {
  const log = []
  const storage = {
    sql: { exec: () => ({ one: () => ({ n: 3 }) }) },
    getBookmarkForTime: async (time) => {
      if (broken) throw Error('no history')
      return 'at-' + time
    },
    getCurrentBookmark: async () => 'now-1',
    onNextSessionRestoreBookmark: async (bookmark) => {
      log.push(bookmark)
      return 'undo-1'
    },
  }
  const request = new Request('https://players.example/admin/restore', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key },
    body: JSON.stringify(body),
  })
  const run = restore(request, {
    key: 'k'.repeat(64),
    storage,
    session: 's1',
    restart: () => log.push('restart') && Response.json({}),
    now,
  })
  return run.then(async (reply) => ({ status: reply.status, body: await reply.json(), log }))
}

test('the restore route exists only while a key is set', () => {
  const request = new Request('https://players.example/admin/restore', { method: 'POST' })
  assert.equal(isRestore(request, undefined), false)
  assert.equal(isRestore(request, ''), false)
  assert.equal(isRestore(request, 'key'), true)
  assert.equal(isRestore(new Request('https://players.example/v1/me', { method: 'POST' }), 'key'), false)
})

test('restoring needs the key and a recent past time, and returns a way back', async () => {
  const wrong = await call({ time: now - day }, 'guess')
  assert.equal(wrong.status, 403)
  assert.deepEqual(wrong.log, [])
  for (const time of [now, now + 1, now - 31 * day, 'yesterday', null]) {
    const refused = await call({ time })
    assert.equal(refused.status, 400)
    assert.deepEqual(refused.log, [])
  }
  assert.deepEqual((await call({})).body, { accounts: 3, session: 's1', bookmark: 'now-1' })
  // Looking up a time changes nothing. Only a bookmark prepares a restore.
  const found = await call({ time: now - day })
  assert.deepEqual(found.body, { bookmark: 'at-' + (now - day) })
  assert.deepEqual(found.log, [])
  const done = await call({ bookmark: found.body.bookmark })
  assert.deepEqual(done.body, { accounts: 3, session: 's1', undo: 'undo-1' })
  assert.deepEqual(done.log, ['at-' + (now - day)])
  assert.equal((await call({ bookmark: 'not valid' })).status, 400)
  assert.deepEqual((await call({ restart: true })).log, ['restart'])
  assert.deepEqual((await call({ restart: true }, 'guess')).log, [])
  const refused = await call({ time: now - day }, undefined, true)
  assert.equal(refused.status, 502)
  assert.equal(refused.body.error, 'Cloudflare refused: no history')
})
