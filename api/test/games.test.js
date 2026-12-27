import test from 'node:test'
import assert from 'node:assert/strict'
import { launch, permit } from './client.js'

const garden = 'https://garden.example',
  coast = 'https://coast.example'
test('a player can resume a game on another device without leaking that save to other games', async (t) => {
  const app = await launch(t)
  const { request } = app,
    user = await app.login()
  const a = await permit(app, user, garden),
    b = await permit(app, user, coast)
  const c = await permit(app, await app.login(), garden)
  const get = (ticket) => request('/v1/save', { token: ticket.token, from: ticket.world })
  const put = (version) =>
    request('/v1/save', {
      method: 'PUT',
      body: { version, data: { level: 5 } },
      token: a.token,
      from: garden,
    })
  const written = await put(0)
  assert.equal(written.version, 1)
  await assert.rejects(put(0), { status: 409 })
  assert.deepEqual(await get(a), written)
  assert.equal((await get(b)).data, null)
  assert.equal((await get(c)).data, null)
  await assert.rejects(request('/v1/journal', { token: a.token, from: garden }), { status: 403 })
  const journal = { version: 0, data: { bookmarks: [garden] } }
  await request('/v1/journal', { token: user.token, method: 'PUT', body: journal })
  assert.deepEqual((await request('/v1/journal', { token: user.token })).data, journal.data)
  await assert.rejects(
    request('/v1/save', {
      method: 'PUT',
      token: b.token,
      body: { version: 0, data: { x: '!'.repeat(65536) } },
    }),
    { status: 413 },
  )
  const exported = await request('/v1/export', { token: user.token })
  assert.ok(!JSON.stringify(exported).includes(user.token))
  assert.equal(exported.saves.length, 2)
})

test('keepsakes have an issuer, explicit read access and a separate game-server verification path', async (t) => {
  const gameKey = 'a-long-random-server-side-value-for-this-test'
  const app = await launch(t, { gameKeys: { [garden]: gameKey } })
  const { request } = app,
    user = await app.login()
  const a = await permit(app, user, garden, ['souvenirs'])
  const b = await permit(app, user, coast, ['inventory'])
  const star = { id: 'star', name: 'Garden star', world: coast, verified: true }
  const collect = (ticket, proof) =>
    request('/v1/items', {
      token: ticket.token,
      body: star,
      headers: proof ? { 'x-door-game-key': proof } : {},
    })
  const souvenir = await collect(a)
  assert.equal(souvenir.world, garden)
  assert.equal(souvenir.verified, false)
  await assert.rejects(collect(b), { status: 403 })
  await assert.rejects(collect(a, 'incorrect'), { status: 403 })
  assert.equal((await collect(a, gameKey)).verified, true)
  assert.equal((await collect(a)).verified, true)
  await assert.rejects(request('/v1/inventory', { token: a.token }), { status: 403 })
  assert.equal((await request('/v1/inventory', { token: b.token })).length, 1)
  assert.equal((await request('/v1/me/inventory', { token: user.token }))[0].verified, true)
  await assert.rejects(request('/v1/me/inventory', { token: b.token }), { status: 401 })
  await assert.rejects(request('/v1/inventory', { token: user.token }), { status: 401 })
})

test('a game can submit personal bests only to its own board, and revocation hides the score', async (t) => {
  const app = await launch(t)
  const { request } = app,
    user = await app.login()
  const a = await permit(app, user, garden, ['scores'])
  const b = await permit(app, user, coast, ['scores'])
  const c = await permit(app, await app.login(), garden, ['profile', 'scores'])
  const post = (ticket, score) => request('/v1/scores', { token: ticket.token, body: { score } })
  await post(a, 80)
  await post(a, 10)
  const rows = await post(c, 100)
  assert.deepEqual(
    rows.map((r) => [r.name, r.score, r.mine]),
    [
      ['Sky', 100, true],
      ['Player', 80, false],
    ],
  )
  assert.equal((await request('/v1/scores', { token: b.token })).length, 0)
  await permit(app, user, garden, [])
  assert.equal((await request('/v1/scores', { token: c.token })).length, 1)
})
