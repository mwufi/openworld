import test from 'node:test'
import assert from 'node:assert/strict'
import { createLocalJWKSet, jwtVerify } from 'jose'
import { launch, permit } from './client.js'
const a = 'https://garden.example',
  b = 'https://coast.example'

test('each origin gets a separate, verifiable identity and only the requested profile fields', async (t) => {
  const app = await launch(t)
  const { request } = app
  const me = await app.login()
  await assert.rejects(request('/v1/tickets', { token: me.token, body: { world: a } }), { status: 403 })
  const garden = await permit(app, me, a, ['saves'])
  const coast = await permit(app, me, b)
  assert.notEqual(garden.subject, coast.subject)
  assert.notEqual(garden.subject, me.player.id)
  assert.equal((await request('/v1/player', { token: garden.token, from: a })).profile, undefined)
  assert.equal((await request('/v1/player', { token: coast.token, from: b })).profile.name, me.player.name)
  await assert.rejects(request('/v1/player', { token: garden.token, from: b }), { status: 403 })
  await assert.rejects(request('/v1/player', { token: me.token, from: a }), { status: 401 })
  await assert.rejects(request('/v1/me', { token: coast.token }), { status: 401 })
  const jwks = await request('/.well-known/jwks.json', { from: b })
  assert.ok(!('d' in jwks.keys[0]))
  const key = createLocalJWKSet(jwks)
  const discovery = await request('/.well-known/door-provider.json')
  const options = { issuer: discovery.issuer, audience: a, typ: 'door+jwt', algorithms: ['ES256'] }
  const { payload } = await jwtVerify(garden.token, key, options)
  assert.equal(payload.sub, garden.subject)
  assert.equal(payload.exp - payload.iat, 300)
  assert.equal(payload.scope, 'saves')
  assert.ok(!JSON.stringify(payload).includes(me.player.id))
  await assert.rejects(jwtVerify(coast.token, key, options))
})

test('changing consent or ending the browser session invalidates game API access immediately', async (t) => {
  const app = await launch(t)
  const { request } = app
  const me = await app.login()
  const ticket = await permit(app, me, a)
  await assert.rejects(permit(app, me, b, ['all']), { status: 400 })
  await assert.rejects(permit(app, me, 'http://insecure.example'), { status: 400 })
  await assert.rejects(permit(app, me, 'https://garden.example/game'), { status: 400 })
  await permit(app, me, a, [])
  await assert.rejects(request('/v1/player', { token: ticket.token, from: a }), { status: 401 })
  const fresh = await permit(app, me, a)
  await request('/v1/session', { method: 'DELETE', token: me.token })
  await assert.rejects(request('/v1/player', { token: fresh.token, from: a }), { status: 401 })
})

test('a studio can identify a returning player without any game data permissions', async (t) => {
  const app = await launch(t)
  const me = await app.login()
  const from = a
  const grant = await permit(app, me, from, ['identity'])
  const ticket = { token: grant.token, from }
  const profile = await app.request('/v1/player', ticket)
  assert.deepEqual(profile, {
    subject: grant.subject,
    world: from,
    issuer: grant.issuer,
    scopes: ['identity'],
  })
  for (const route of ['save', 'inventory', 'scores'])
    await assert.rejects(app.request('/v1/' + route, ticket), { status: 403 })
  const next = await permit(app, me, from, ['identity'])
  assert.equal(next.subject, grant.subject)

  // Revoking stops all access. Approving again brings back the same player.
  await permit(app, me, from, [])
  assert.deepEqual(await app.request('/v1/grants', { token: me.token }), [])
  await assert.rejects(app.request('/v1/player', { token: next.token, from }), { status: 401 })
  await assert.rejects(app.request('/v1/tickets', { token: me.token, body: { world: from } }), {
    status: 403,
  })
  const again = await permit(app, me, from, ['identity'])
  assert.equal(again.subject, grant.subject)
})
