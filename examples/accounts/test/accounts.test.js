// Runs against the real player service, so install that example's packages too.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { launch, permit } from '../../player-service/test/client.js'
import { gameServer } from '../server.js'
import { doorAccounts } from '../accounts.js'
import { sqliteStore } from '../store.js'

const world = 'https://coins.example'
const secret = 'a-test-secret-with-enough-characters'

async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const { port } = probe.address()
  await new Promise((done) => probe.close(done))
  return port
}

async function setup(t) {
  const port = await freePort()
  const issuer = 'http://127.0.0.1:' + port
  const door = await launch(t, { issuer, port })
  const server = gameServer({ issuer, world, secret, store: sqliteStore() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  async function game(path, { method = 'POST', session, ticket } = {}) {
    const headers = {}
    if (session) headers.Authorization = 'Bearer ' + session
    if (ticket) headers['Door-Ticket'] = ticket
    const res = await fetch(base + path, { method, headers })
    return { status: res.status, ...(await res.json()) }
  }
  const user = await door.login()
  const ticket = async (site = world) => (await permit(door, user, site, ['identity'])).token
  return { door, game, user, ticket }
}

test('a new player gets an account and finds the same stats next time', async (t) => {
  const { game, ticket } = await setup(t)
  const first = await game('/door/session', { ticket: await ticket() })
  assert.equal(first.outcome, 'new')
  assert.equal((await game('/coins', { session: first.session })).coins, 1)
  const again = await game('/door/session', { ticket: await ticket() })
  assert.equal(again.outcome, 'returning')
  assert.deepEqual(again.player, { id: first.player.id, coins: 1, guest: false })
  assert.equal((await game('/me', { method: 'GET', session: again.session })).coins, 1)
})

test('a guest keeps their progress, and the old guest session stops working', async (t) => {
  const { game, ticket } = await setup(t)
  const guest = await game('/door/guest')
  assert.equal(guest.player.guest, true)
  await game('/coins', { session: guest.session })
  const joined = await game('/door/session', { ticket: await ticket(), session: guest.session })
  assert.equal(joined.outcome, 'guest-kept')
  assert.deepEqual(joined.player, { id: guest.player.id, coins: 1, guest: false })
  assert.equal((await game('/me', { method: 'GET', session: guest.session })).status, 401)
  assert.equal((await game('/me', { method: 'GET', session: joined.session })).status, 200)

  // On a second device the saved account wins over a new guest.
  const other = await game('/door/guest')
  const back = await game('/door/session', { ticket: await ticket(), session: other.session })
  assert.equal(back.outcome, 'returning')
  assert.equal(back.player.id, guest.player.id)
  assert.equal((await game('/me', { method: 'GET', session: other.session })).id, other.player.id)
})

test('refuses tickets for another game, altered tickets and swapped credentials', async (t) => {
  const { game, ticket } = await setup(t)
  const elsewhere = await ticket('https://other.example')
  assert.equal((await game('/door/session', { ticket: elsewhere })).status, 401)
  const good = await ticket()
  const [head, body, signature] = good.split('.')
  const claims = JSON.parse(Buffer.from(body, 'base64url'))
  const forged = Buffer.from(JSON.stringify({ ...claims, sub: 'someone-else' })).toString('base64url')
  assert.equal((await game('/door/session', { ticket: [head, forged, signature].join('.') })).status, 401)
  assert.equal((await game('/door/session')).status, 400)
  // A Door ticket isn't a game session, and a game session isn't a ticket.
  assert.equal((await game('/me', { method: 'GET', session: good })).status, 401)
  const { session } = await game('/door/session', { ticket: good })
  assert.equal((await game('/door/session', { ticket: session })).status, 401)

  // Nobody can rewrite their own session to open another player.
  const [note, seal] = session.split('.')
  const edited = { ...JSON.parse(Buffer.from(note, 'base64url')), id: 'someone-else' }
  const swapped = Buffer.from(JSON.stringify(edited)).toString('base64url') + '.' + seal
  for (const bad of [swapped, note, note + '.', '.' + seal, session + '.x', 'x.y'])
    assert.equal((await game('/me', { method: 'GET', session: bad })).status, 401)
})

test('an outage is reported as an outage, and existing sessions keep working', async (t) => {
  const { door, game, ticket } = await setup(t)
  const pass = await ticket()
  const guest = await game('/door/guest')
  await door.close()
  assert.equal((await game('/door/session', { ticket: pass })).status, 503)
  assert.equal((await game('/coins', { session: guest.session })).coins, 1)
})

test('a player who revokes the game and comes back finds the same stats', async (t) => {
  const { door, game, user, ticket } = await setup(t)
  const first = await game('/door/session', { ticket: await ticket() })
  await game('/coins', { session: first.session })
  await permit(door, user, world, [])
  const back = await game('/door/session', { ticket: await ticket() })
  assert.equal(back.outcome, 'returning')
  assert.deepEqual(back.player, { id: first.player.id, coins: 1, guest: false })
})

test('a second Door account can be linked, but never taken from another player', async (t) => {
  const { door, game, ticket } = await setup(t)
  const first = await game('/door/session', { ticket: await ticket() })
  await game('/coins', { session: first.session })
  const pass = async (user) => (await permit(door, user, world, ['identity'])).token
  const second = await pass(await door.login())
  assert.equal((await game('/door/link', { ticket: second, session: first.session })).linked, true)
  const back = await game('/door/session', { ticket: second })
  assert.deepEqual(back.player, { id: first.player.id, coins: 1, guest: false })

  const taken = await pass(await door.login())
  await game('/door/session', { ticket: taken })
  assert.equal((await game('/door/link', { ticket: taken, session: first.session })).status, 409)
  const guest = await game('/door/guest')
  assert.equal((await game('/door/link', { ticket: taken, session: guest.session })).status, 401)
})

test('an expired session is refused', async (t) => {
  const store = sqliteStore()
  t.after(store.close)
  const door = doorAccounts({ issuer: world, world, secret, store, guestDays: 0 })
  assert.equal(await door.readSession((await door.playAsGuest()).session), null)
})
