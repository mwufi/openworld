import test from 'node:test'
import assert from 'node:assert/strict'
import { launch, permit } from './client.js'
import { digest, secret } from '../core.js'

const site = 'https://arena.example'
const callback = site + '/door/callback'
const issuer = 'http://localhost:8084'
async function setup(t) {
  const app = await launch(t, { redirects: [callback, site + '/other'] })
  const me = await app.login()
  const verifier = secret()
  const request = {
    client_id: site,
    redirect_uri: callback,
    response_type: 'code',
    scope: 'identity',
    code_challenge_method: 'S256',
    code_challenge: digest(verifier),
    state: secret(),
  }
  const approve = async () => {
    const approved = await app.request('/v1/oauth/approve', { body: request, token: me.token })
    const url = new URL(approved.location)
    assert.equal(url.origin + url.pathname, callback)
    assert.equal(url.searchParams.get('state'), request.state)
    assert.equal(url.searchParams.get('iss'), issuer)
    assert.ok(!approved.location.includes(me.token))
    return url.searchParams.get('code')
  }
  const exchange = async (code, overrides = {}, from = site) => {
    const response = await fetch(app.base + '/oauth/token', {
      method: 'POST',
      headers: { Origin: from },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: site,
        code_verifier: verifier,
        redirect_uri: callback,
        ...overrides,
      }),
    })
    const json = await response.json()
    if (!response.ok) throw Error(json.error)
    return json
  }
  return { app, me, request, approve, exchange }
}

test('the authorization page only permits registered callbacks and S256', async (t) => {
  const { app, request } = await setup(t)
  const metadata = await app.request('/.well-known/oauth-authorization-server')
  assert.equal(metadata.issuer, issuer)
  assert.deepEqual(metadata.code_challenge_methods_supported, ['S256'])
  const inspect = (overrides, from) =>
    app.request('/v1/oauth/inspect', { body: { ...request, ...overrides }, from })
  const { cancel, world } = await inspect()
  assert.equal(world, site)
  assert.equal(new URL(cancel).searchParams.get('error'), 'access_denied')
  for (const change of [
    { redirect_uri: callback + '/' },
    { client_id: site + '.invalid' },
    { scope: 'profile' },
    { state: '' },
    { code_challenge: 'short' },
    { code_challenge_method: 'plain' },
    { response_type: 'token' },
  ])
    await assert.rejects(inspect(change), { status: 400 })
  await assert.rejects(inspect({}, site), { status: 403 })
  await assert.rejects(app.request('/v1/oauth/approve', { body: request }), { status: 401 })
})

test('a code is bound to its callback, verifier and live player session, then spent once', async (t) => {
  const { app, me, approve, exchange } = await setup(t)
  const code = await approve()
  await assert.rejects(exchange(code, { code_verifier: secret() }), /invalid_grant/)
  await assert.rejects(exchange(code, { redirect_uri: site + '/other' }), /invalid_grant/)
  await assert.rejects(exchange(code, {}, 'https://another.example'), /invalid_client/)
  const tokens = await exchange(code)
  assert.equal(tokens.scope, 'identity')
  assert.ok(tokens.expires_in > 0 && tokens.expires_in <= 300)
  await assert.rejects(exchange(code), /invalid_grant/)
  const revoked = await approve()
  await permit(app, me, site, [])
  await assert.rejects(exchange(revoked), /invalid_grant/)
  const ended = await approve()
  await app.request('/v1/session', { method: 'DELETE', token: me.token })
  await assert.rejects(exchange(ended), /invalid_grant/)
})

test('the browser and a studio sign-in agree on the player without sharing game permissions', async (t) => {
  const { app, me, approve, exchange } = await setup(t)
  const game = await permit(app, me, site, ['profile', 'saves'])
  const { access_token: token } = await exchange(await approve())
  const auth = { token, from: site }
  const who = await app.request('/v1/player', auth)
  assert.deepEqual(who, { issuer, world: site, subject: game.subject, scopes: ['identity'] })
  await assert.rejects(app.request('/v1/save', auth), { status: 403 })
  const embedded = await app.request('/v1/player', { token: game.token, from: site })
  assert.equal(embedded.profile.name, me.player.name)
  assert.deepEqual(embedded.scopes, ['profile', 'saves'])
  await permit(app, me, site, [])
  await assert.rejects(app.request('/v1/player', auth), { status: 401 })
})
