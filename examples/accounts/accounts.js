// Door sign-in for a game server. Copy this file into your game. It trades a
// signed Door ticket for a session with your own player, then steps aside.
import { SignJWT, createRemoteJWKSet, jwtVerify } from 'jose'

const day = 24 * 60 * 60
const sessionType = 'game-session+jwt'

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
  const signingKey = new TextEncoder().encode(secret)
  const doorKeys = createRemoteJWKSet(new URL('/.well-known/jwks.json', issuer))

  // The issuer, its keys and the audience all come from your configuration,
  // never from the ticket.
  async function verifyTicket(ticket) {
    try {
      const { payload } = await jwtVerify(ticket, doorKeys, {
        issuer,
        audience: world,
        algorithms: ['ES256'],
        typ: 'door+jwt',
        requiredClaims: ['sub', 'iat', 'exp', 'jti', 'scope'],
        maxTokenAge: '5m',
      })
      return { issuer, subject: payload.sub }
    } catch (error) {
      // Tell an outage apart from a bad ticket, so a player isn't asked to sign in again.
      const code = error.code ?? ''
      if (/^ERR_J(WT|WS|OSE_ALG)/.test(code) || code === 'ERR_JWKS_NO_MATCHING_KEY')
        throw new AccountError(401, 'Sign in with Door again.')
      throw new AccountError(503, 'Can’t reach the sign-in service.')
    }
  }

  async function startSession(player, guest) {
    const seconds = guest ? guestDays * day : sessionSeconds
    const token = await new SignJWT({ guest })
      .setProtectedHeader({ alg: 'HS256', typ: sessionType })
      .setIssuer(world)
      .setAudience(world)
      .setSubject(String(player.id))
      .setIssuedAt()
      .setExpirationTime(Math.floor(Date.now() / 1000) + seconds)
      .sign(signingKey)
    return { session: token, expires: Date.now() + seconds * 1000, guest, player }
  }

  // Returns your player, or null when the session is missing, old or replaced.
  async function readSession(token) {
    if (!token) return null
    let claims
    try {
      ;({ payload: claims } = await jwtVerify(token, signingKey, {
        issuer: world,
        audience: world,
        algorithms: ['HS256'],
        typ: sessionType,
        requiredClaims: ['sub', 'exp'],
      }))
    } catch {
      return null
    }
    const player = await store.player(claims.sub)
    // Once a guest signs in, their old guest session must stop opening the account.
    if (!player || (claims.guest && !player.guest)) return null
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
      return { ...(await startSession(player, false)), outcome }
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
          if (path !== '/door/guest' && !ticket) throw new AccountError(400, 'Send a Door-Ticket header.')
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
