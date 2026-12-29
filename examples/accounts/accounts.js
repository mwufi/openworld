// Door sign-in for a game server. Copy this file into your game. It trades a
// Door ticket for a session with your own player. Nothing to install.
import { createHmac, timingSafeEqual } from 'node:crypto'

const day = 24 * 60 * 60

export class AccountError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

/**
 * issuer  The one identity service you trust, for example https://id.example
 * world   Your game's exact public origin. Tickets for other games are refused.
 * secret  At least 32 characters, kept on your server. Signs your own sessions.
 * store   Your database. See store.js for the four functions it needs.
 */
export function doorAccounts({ issuer, world, secret, store, sessionSeconds = 3600, guestDays = 30 }) {
  for (const value of [issuer, world])
    if (new URL(value).origin !== value) throw Error('Use an exact origin without a path or trailing slash.')
  if (typeof secret !== 'string' || secret.length < 32) throw Error('Use a secret of at least 32 characters.')

  // Ask the identity service who this ticket belongs to. The service checks its
  // own signature and expiry. We check that the ticket was meant for us.
  async function verifyTicket(ticket) {
    let response, who
    try {
      response = await fetch(issuer + '/v1/player', {
        headers: { Authorization: 'Bearer ' + ticket },
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      })
      who = await response.json()
    } catch {
      throw new AccountError(503, 'Can’t reach the sign-in service.')
    }
    if (response.status >= 500 || response.status === 429)
      throw new AccountError(503, 'The sign-in service is busy.')
    if (!response.ok || who.issuer !== issuer || who.world !== world || typeof who.subject !== 'string')
      throw new AccountError(401, 'Sign in with Door again.')
    return { issuer, subject: who.subject }
  }

  // Our own session is a signed note: player, guest or not, and an expiry.
  const sign = (text) => createHmac('sha256', secret).update(text).digest()
  function startSession(player, guest) {
    const expires = Date.now() + (guest ? guestDays * day : sessionSeconds) * 1000
    const note = Buffer.from(JSON.stringify({ id: player.id, guest, expires })).toString('base64url')
    return { session: note + '.' + sign(note).toString('base64url'), expires, guest, player }
  }

  // Returns your player, or null when the session is missing, old or replaced.
  async function readSession(token) {
    const [note, signature, extra] = String(token ?? '').split('.')
    if (!note || !signature || extra !== undefined) return null
    const given = Buffer.from(signature, 'base64url')
    const expected = sign(note)
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
    const { id, guest, expires } = JSON.parse(Buffer.from(note, 'base64url'))
    if (expires <= Date.now()) return null
    const player = await store.player(id)
    // Once a guest signs in, their old guest session must stop opening the account.
    if (!player || (guest && !player.guest)) return null
    return player
  }

  const accounts = {
    verifyTicket,
    readSession,

    async playAsGuest() {
      return startSession(await store.createGuest(), true)
    },

    // New players get a row. Returning players get their old one. A guest who
    // signs in for the first time keeps what they earned.
    async signIn(ticket, session) {
      const login = await verifyTicket(ticket)
      const current = await readSession(session)
      const { player, outcome } = await store.signIn(login, current?.guest ? current.id : null)
      return { ...startSession(player, false), outcome }
    },

    // For a player who already signed in to your game some other way.
    async link(ticket, session) {
      const login = await verifyTicket(ticket)
      const current = await readSession(session)
      if (!current || current.guest) throw new AccountError(401, 'Sign in to the game first.')
      return accounts.linkPlayer(current.id, login)
    },
    async linkPlayer(id, login) {
      if (!(await store.link(id, login)))
        throw new AccountError(409, 'This Door account already belongs to another player.')
      return { linked: true }
    },

    // Mount once, before your routes. Works with Express, Connect or node:http.
    async middleware(req, res, next) {
      const session = /^Bearer ([\w.-]+)$/.exec(req.headers.authorization ?? '')?.[1]
      const ticket = req.headers['door-ticket']
      const actions = {
        '/door/guest': () => accounts.playAsGuest(),
        '/door/session': () => accounts.signIn(ticket, session),
        '/door/link': () => accounts.link(ticket, session),
      }
      try {
        const path = (req.originalUrl ?? req.url).split('?')[0]
        if (Object.hasOwn(actions, path)) {
          if (req.method !== 'POST') throw new AccountError(405, 'Use POST.')
          if (path !== '/door/guest' && !/^[\w.-]+$/.test(ticket ?? ''))
            throw new AccountError(400, 'Send a Door-Ticket header.')
          return reply(res, 200, await actions[path]())
        }
        req.player = await readSession(session)
      } catch (error) {
        if (!(error instanceof AccountError)) return next(error)
        return reply(res, error.status, { error: error.message })
      }
      return next()
    },

    // Put this in front of any route that needs a player. Guests count.
    required(req, res, next) {
      if (req.player) return next()
      reply(res, 401, { error: 'Start a session first.' })
    },
  }
  return accounts
}

function reply(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}
