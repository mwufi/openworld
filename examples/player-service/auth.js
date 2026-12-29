import { randomBytes, randomUUID } from 'node:crypto'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import { getAddress, isAddress, verifyMessage } from 'viem'
import { createSiweMessage } from 'viem/siwe'
import { bearer, check, digest, label, Problem, profile, secret, session } from './core.js'

const ttl = 180_000
const lifetime = 12 * 60 * 60 * 1000

function profileColor(value) {
  check(typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value), 'Use a six-digit hex color.')
  return value
}

// signups limits new accounts per address per hour on a public service.
export function authentication({ store, client, issuer, route, signups = Infinity }) {
  const { one, run, all, write } = store
  const rpID = new URL(client).hostname
  const created = new Map()
  const attempts = new Map()
  const methods = {
    register: {
      async start({ name, link }) {
        const options = await generateRegistrationOptions({
          rpID,
          rpName: 'Door · ' + new URL(issuer).host,
          userName: name + ' · ' + randomBytes(3).toString('hex'),
          userDisplayName: name,
          timeout: ttl,
          supportedAlgorithmIDs: [-7, -257, -8],
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
          excludeCredentials: link
            ? all("SELECT id FROM logins WHERE player=? AND kind='passkey'", link.player).map((r) => ({
                id: r.id.slice(2),
              }))
            : [],
        })
        return { options }
      },
      async verify({ options }, response) {
        const result = await verifyRegistrationResponse({
          expectedChallenge: options.challenge,
          expectedOrigin: client,
          expectedRPID: rpID,
          response,
          requireUserVerification: true,
          supportedAlgorithmIDs: [-7, -257, -8],
        })
        check(result.verified)
        const { id, publicKey, counter } = result.registrationInfo.credential
        return { id: 'p:' + id, kind: 'passkey', publicKey, counter }
      },
    },
    passkey: {
      async start() {
        return {
          options: await generateAuthenticationOptions({ rpID, userVerification: 'required', timeout: ttl }),
        }
      },
      async verify({ options }, response) {
        const row = one('SELECT * FROM logins WHERE id=?', 'p:' + response.id)
        check(row)
        const { verified, authenticationInfo } = await verifyAuthenticationResponse({
          credential: { id: response.id, publicKey: row.publicKey, counter: row.counter },
          response,
          expectedChallenge: options.challenge,
          expectedOrigin: client,
          expectedRPID: rpID,
          requireUserVerification: true,
        })
        check(verified)
        return { ...row, counter: authenticationInfo.newCounter, oldCounter: row.counter }
      },
    },
    wallet: {
      async start({ body, expires, link }) {
        check(typeof body.address === 'string' && isAddress(body.address), 'Choose an Ethereum account.')
        const address = getAddress(body.address)
        check(Number.isSafeInteger(body.chainId) && body.chainId > 0, 'Invalid chain.')
        const message = createSiweMessage({
          domain: new URL(client).host,
          uri: issuer + '/',
          version: '1',
          address,
          chainId: body.chainId,
          statement: link
            ? 'Link this wallet to your Door player.'
            : 'Sign in to Door. This does not authorize a transaction.',
          nonce: randomBytes(16).toString('hex'),
          issuedAt: new Date(),
          expirationTime: new Date(expires),
        })
        return { options: { address, message } }
      },
      async verify({ options: { address, message } }, signature) {
        check(typeof signature === 'string' && /^0x[0-9a-fA-F]{130}$/.test(signature))
        check(await verifyMessage({ address, message, signature }))
        return { id: 'w:' + address, kind: 'wallet' }
      },
    },
  }
  function clean() {
    const now = Date.now()
    run('DELETE FROM challenges WHERE expires<=?', now)
    for (const log of [attempts, created])
      for (const [ip, bucket] of log) if (bucket.until <= now) log.delete(ip)
    run('DELETE FROM sessions WHERE expires<=?', now)
  }
  function me(id) {
    return {
      ...profile(store, id),
      issuer,
      methods: all('SELECT kind,created FROM logins WHERE player=? ORDER BY created', id),
    }
  }
  function createSession(player) {
    const token = secret(),
      expires = Date.now() + lifetime
    run('INSERT INTO sessions VALUES (?,?,?)', digest(token), player, expires)
    return { token, expires, player: me(player) }
  }
  function optionalSession(req) {
    return req.headers.authorization ? session(store, bearer(req)) : null
  }
  route('POST', '/v1/auth/challenge', 'browser', async ({ req, body }) => {
    clean()
    const ip = req.socket.remoteAddress
    const bucket = attempts.get(ip) || { count: 0, until: Date.now() + 60_000 }
    const waiting = one('SELECT count(*) AS n FROM challenges').n
    check(++bucket.count <= 60 && waiting < 10000, 'Too many sign-in attempts. Try again in a minute.', 429)
    attempts.set(ip, bucket)
    const method = body.method
    check(typeof method === 'string' && Object.hasOwn(methods, method), 'Unknown sign-in method.')
    const link = optionalSession(req)
    check(!(link && method === 'passkey'), 'Choose register to add another passkey.')
    const name = link ? profile(store, link.player).name : label(body.name ?? 'Explorer', 24)
    const color = profileColor(body.color ?? '#55d5b2')
    const id = secret(),
      expires = Date.now() + ttl
    const entry = await methods[method].start({ name, link, body, expires })
    // A player can take minutes to answer a passkey prompt. Keep the challenge
    // somewhere that survives a restart.
    run(
      'INSERT INTO challenges VALUES (?,?,?)',
      id,
      JSON.stringify({ ...entry, method, name, color, session: link?.hash }),
      expires,
    )
    return { id, expires, options: entry.options }
  })
  route('POST', '/v1/auth/verify', 'browser', async ({ body, req }) => {
    check(typeof body.id === 'string', 'Start sign-in again.', 401)
    const row = one('SELECT value FROM challenges WHERE id=? AND expires>?', body.id, Date.now())
    run('DELETE FROM challenges WHERE id=?', body.id)
    const entry = row && JSON.parse(row.value)
    const link = optionalSession(req)
    check(entry && entry.session === link?.hash, 'Start sign-in again.', 401)
    let credential
    try {
      credential = await methods[entry.method].verify(entry, body.response)
    } catch {
      throw new Problem(401, 'Could not verify this sign-in. Please try again.')
    }
    return write(() => {
      if (link) session(store, bearer(req))
      const known = one('SELECT * FROM logins WHERE id=?', credential.id)
      if (entry.method === 'passkey') {
        check(
          known && credential.player === known.player && credential.oldCounter === known.counter,
          'Please sign in again.',
          401,
        )
        run('UPDATE logins SET counter=? WHERE id=?', credential.counter, credential.id)
      }
      if (known) {
        check(!link && entry.method !== 'register', 'This sign-in is already linked.', 409)
        return createSession(known.player)
      }
      if (!link) {
        const ip = req.socket.remoteAddress
        const bucket = created.get(ip) || { count: 0, until: Date.now() + 3_600_000 }
        check(++bucket.count <= signups, 'Too many new accounts from this network. Try again later.', 429)
        created.set(ip, bucket)
      }
      const id = link?.player || randomUUID()
      if (!link) run('INSERT INTO players VALUES(?,?,?,?)', id, entry.name, entry.color, Date.now())
      run(
        'INSERT INTO logins VALUES(?,?,?,?,?,?)',
        credential.id,
        id,
        credential.kind,
        credential.publicKey ?? null,
        credential.counter ?? null,
        Date.now(),
      )
      return link ? { player: me(id) } : createSession(id)
    })
  })
  route('GET', '/v1/me', 'account', ({ owner }) => me(owner.player))
  route('PATCH', '/v1/me', 'account', ({ owner, body }) => {
    const old = profile(store, owner.player)
    const name = label(body.name ?? old.name, 24),
      color = profileColor(body.color ?? old.color)
    run('UPDATE players SET name=?,color=? WHERE id=?', name, color, old.id)
    return me(old.id)
  })
  route('DELETE', '/v1/session', 'account', ({ owner }) => {
    run('DELETE FROM sessions WHERE hash=?', owner.hash)
  })
  route('DELETE', '/v1/me', 'account', ({ owner, body }) => {
    check(body.confirm === owner.player, 'Confirm which account to delete.')
    run('DELETE FROM players WHERE id=?', owner.player)
  })
  return { methods: Object.keys(methods) }
}
