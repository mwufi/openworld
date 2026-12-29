import test from 'node:test'
import assert from 'node:assert/strict'
import { Provider, issuerOrigin, walletMessage } from '../browser/provider.js'
import { Traveler } from '../browser/account.js'

const client = 'https://viewer.example'
const issuer = 'https://players.example'
const world = 'https://play.example'
const now = Date.now()
const account = '0x' + '0a'.repeat(20)

test('a provider cannot substitute a transaction or a different sign-in request', () => {
  const msg = [
    'viewer.example wants you to sign in with your Ethereum account:',
    account,
    '',
    'Sign in to Door. This does not authorize a transaction.',
    '',
    'URI: ' + issuer + '/',
    'Version: 1',
    'Chain ID: 8453',
    'Nonce: ' + '5'.repeat(32),
    'Issued At: ' + new Date(now).toISOString(),
    'Expiration Time: ' + new Date(now + 180000).toISOString(),
  ].join('\n')
  const sign = (message) =>
    walletMessage(
      { message, address: account },
      { host: 'viewer.example', issuer, account, chainId: 8453, link: false },
    )
  assert.equal(sign(msg), '0x' + Buffer.from(msg).toString('hex'))
  for (const bad of [
    '0x00',
    msg.replace('8453', '1'),
    msg.replace('viewer', 'games'),
    msg + '\nExtra',
    msg.replace(issuer, world),
  ])
    assert.throws(() => sign(bad))
  assert.throws(() => issuerOrigin('https://login.example/redirect'))
})

test('single-flight game credentials are bound to a session, issuer and game', async () => {
  const p = new Provider(issuer)
  p.session = { token: 'player' }
  const session = p.session
  let count = 0
  p.send = async (path, method, body, token) => {
    assert.equal(path, '/v1/tickets')
    assert.equal(token, session.token)
    count++
    return { token: 'game', issuer, world, expires: Date.now() + 300000 }
  }
  const [a, b] = await Promise.all([p.ticket(world), p.ticket(world)])
  assert.equal(a.token, 'game')
  assert.equal(a, b)
  assert.equal(count, 1)
  await assert.rejects(p.ticket('https://other.example'), /access changed/)
  p.tickets.clear()
  const waiting = p.ticket(world)
  p.forget()
  await assert.rejects(waiting, /access changed/)
})

test('direct game sites have local play but no player session or provider', async () => {
  const p = new Traveler({ site: true, client, api: issuer })
  await p.resume()
  assert.ok(!p.provider)
  await assert.rejects(p.signin('wallet', 'Alice'), /Open the Door browser/)
  await assert.rejects(p.request({ origin: world }, 'ticket'), /Sign in/)
})

test('cloud access only starts after consent and revocation hides the cloud bag', async (t) => {
  const data = new Map()
  globalThis.localStorage = { getItem: (key) => data.get(key), setItem: (k, v) => data.set(k, v) }
  globalThis.window = {}
  window.top = window
  globalThis.location = { origin: client }
  t.after(() => {
    delete globalThis.localStorage
    delete globalThis.window
    delete globalThis.location
  })
  const p = new Traveler({ site: false, client, api: issuer })
  const peer = { origin: world }
  const find = { id: 'shell', name: 'Blue shell', icon: 'gem' }
  await p.request(peer, 'collect', find)
  const calls = []
  const provider = p.provider
  provider.session = { token: 'player' }
  provider.account = async (path, method, body) => {
    if (path === 'me') return { name: 'Jo', color: '#123456', issuer, id: '1' }
    if (path === 'me/inventory') return []
    if (path === 'grants') return body?.scopes.length ? [body] : []
    throw Error('Unexpected account operation')
  }
  provider.game = async (origin, path, verb, body) => {
    calls.push({ origin, path, verb, body })
    if (path === 'items') return { ...body, world, verified: false, issued: now }
    if (path === 'save?slot=game')
      return body ? { version: body.version + 1, data: body.data } : { version: 3, data: {} }
    throw Error('Unsupported operation')
  }
  await p.attach()
  assert.equal(p.view(peer).player, null)
  assert.deepEqual(p.view(peer).bag, [])
  await assert.rejects(p.request(peer, 'ticket'), /Sign in/)
  assert.equal(calls.length, 0)
  await p.setPermissions(world, ['profile', 'souvenirs', 'saves'])
  assert.equal(calls[0].path, 'items')
  assert.equal(p.view(peer).bag[0].id, 'shell')
  assert.equal(p.view(peer).player.name, 'Jo')
  assert.equal((await p.request(peer, 'load', { slot: 'game' })).version, 3)
  assert.equal((await p.request(peer, 'save', { slot: 'game', data: { level: 4 } })).version, 4)
  assert.equal(calls.length, 3)
  await p.setPermissions(world, [])
  assert.equal(p.view(peer).player, null)
  assert.equal(p.view(peer).bag.length, 0)
  assert.equal(p.bag.length, 1)
})

test('an older account refresh cannot reinstate a revoked grant', async () => {
  const p = new Traveler({ site: true })
  p.provider = new Provider(issuer)
  p.provider.session = { token: 'player' }
  p.identity = { issuer, id: '1' }
  p.items = []
  const previous = [{ world, scopes: ['profile'] }]
  p.access = previous
  p.provider.tickets.set(world, { token: 'old' })
  p.versions.set(world + '/game', 2)
  let respond
  const delayed = new Promise((resolve) => {
    respond = resolve
  })
  p.provider.account = async (path, method) => (method === 'PUT' ? [] : delayed)
  const loading = p.refreshAccess(world)
  assert.deepEqual(p.permitted(world), [])
  assert.equal(p.provider.tickets.has(world), false)
  assert.equal(p.versions.has(world + '/game'), false)
  await p.setPermissions(world, [])
  respond(previous)
  await loading
  assert.deepEqual(p.permitted(world), [])
})

test('service failures tell a game whether to ask, wait or reload', async (t) => {
  const p = new Provider(issuer)
  const real = globalThis.fetch
  t.after(() => (globalThis.fetch = real))
  for (const [status, code] of [
    [401, 'permission'],
    [403, 'permission'],
    [409, 'conflict'],
    [429, 'offline'],
    [503, 'offline'],
    [400, undefined],
  ]) {
    globalThis.fetch = async () => new Response('{"error":"No."}', { status })
    await assert.rejects(p.send('/v1/save'), (e) => e.code === code && e.status === status)
  }
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch')
  }
  await assert.rejects(p.send('/v1/save'), { code: 'offline' })
})
