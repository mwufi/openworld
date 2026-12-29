import { randomUUID } from 'node:crypto'
import { SignJWT, exportJWK, generateKeyPair, importJWK, jwtVerify } from 'jose'
import { bearer, check, origin, Problem, profile } from './core.js'

const scopes = ['identity', 'profile', 'saves', 'inventory', 'souvenirs', 'scores']
const algorithm = 'ES256'
const typ = 'door+jwt'

async function signingKeys(store) {
  store.db.exec('CREATE TABLE IF NOT EXISTS signing (id TEXT PRIMARY KEY, value TEXT NOT NULL)')
  if (!store.one('SELECT 1 FROM signing')) {
    const { privateKey } = await generateKeyPair(algorithm, { extractable: true })
    const jwk = await exportJWK(privateKey)
    store.run(
      "INSERT OR IGNORE INTO signing VALUES ('current',?)",
      JSON.stringify({ ...jwk, kid: randomUUID(), alg: algorithm }),
    )
  }
  const saved = JSON.parse(store.one("SELECT value FROM signing WHERE id='current'").value)
  const { kty, crv, x, y, alg, kid } = saved
  const jwk = { kty, crv, x, y, alg, kid, use: 'sig' }
  return { jwk, signer: await importJWK(saved), verifier: await importJWK(jwk) }
}

// A game can verify its short-lived ticket without calling us on each frame.
// The provider also checks live session and grant state on every data request.
export async function grants({ route, store, client, issuer }) {
  const { db, run, all, one, write } = store
  const { jwk, signer, verifier } = await signingKeys(store)
  const jwks = issuer + '/.well-known/jwks.json'
  route('GET', '/.well-known/jwks.json', 'public', () => ({ keys: [jwk] }))
  db.exec(`
    CREATE TABLE IF NOT EXISTS grants (
      player TEXT NOT NULL REFERENCES players ON DELETE CASCADE,
      world TEXT NOT NULL, subject TEXT UNIQUE NOT NULL, scopes TEXT NOT NULL,
      modified INTEGER NOT NULL, PRIMARY KEY(player,world)
    );
    CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY, subject TEXT NOT NULL REFERENCES grants(subject) ON DELETE CASCADE,
      session TEXT NOT NULL REFERENCES sessions(hash) ON DELETE CASCADE, expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS tickets_session ON tickets (session);
    CREATE INDEX IF NOT EXISTS tickets_grant ON tickets (subject);
  `)
  function list(player) {
    return all('SELECT world,scopes,modified FROM grants WHERE player=? ORDER BY modified DESC', player)
      .map((g) => ({ ...g, scopes: JSON.parse(g.scopes) }))
      .filter((g) => g.scopes.length)
  }
  route('GET', '/v1/grants', 'account', ({ owner }) => list(owner.player))
  route('PUT', '/v1/grants', 'account', ({ owner, body }) => {
    const world = origin(body.world)
    check(world !== client && world !== issuer, 'Choose a separate game origin.')
    check(
      Array.isArray(body.scopes) &&
        body.scopes.length <= scopes.length &&
        body.scopes.every((s) => scopes.includes(s)),
      'Unknown permission.',
    )
    const allowed = [...new Set(body.scopes)]
    write(() => {
      const current = one('SELECT subject FROM grants WHERE player=? AND world=?', owner.player, world)
      if (current) run('DELETE FROM tickets WHERE subject=?', current.subject)
      if (!allowed.length) {
        // Keep the subject with no permissions. A player who changes their mind
        // then gets their old stats back instead of looking like someone new.
        run(
          "UPDATE grants SET scopes='[]',modified=? WHERE player=? AND world=?",
          Date.now(),
          owner.player,
          world,
        )
      } else {
        const count = one('SELECT count(*) AS n FROM grants WHERE player=?', owner.player).n
        check(current || count < 256, 'You’ve reached the limit of 256 connected games.', 409)
        run(
          `INSERT INTO grants VALUES(?,?,?,?,?)
             ON CONFLICT(player,world) DO UPDATE SET scopes=excluded.scopes,modified=excluded.modified`,
          owner.player,
          world,
          randomUUID(),
          JSON.stringify(allowed),
          Date.now(),
        )
      }
    })
    return list(owner.player)
  })
  async function issue(owner, world, only) {
    const grant = one('SELECT * FROM grants WHERE player=? AND world=?', owner.player, world)
    check(grant, 'This game needs permission.', 403)
    const approved = JSON.parse(grant.scopes)
    const allowed = only || approved
    check(
      allowed.length && allowed.every((scope) => approved.includes(scope)),
      'This game needs permission.',
      403,
    )
    const id = randomUUID(),
      exp = Math.floor(Math.min(owner.expires, Date.now() + 300000) / 1000)
    run('DELETE FROM tickets WHERE expires<=?', Date.now())
    const count = one('SELECT count(*) AS n FROM tickets WHERE session=?', owner.hash).n
    check(count < 180, 'Too many tickets. Wait a minute.', 429)
    run('INSERT INTO tickets VALUES(?,?,?,?)', id, grant.subject, owner.hash, exp * 1000)
    const token = await new SignJWT({ scope: allowed.join(' ') })
      .setProtectedHeader({ typ, alg: algorithm, kid: jwk.kid })
      .setIssuer(issuer)
      .setAudience(world)
      .setSubject(grant.subject)
      .setJti(id)
      .setIssuedAt()
      .setExpirationTime(exp)
      .sign(signer)
    return { token, expires: exp * 1000, scopes: allowed, subject: grant.subject, issuer, world }
  }
  route('POST', '/v1/tickets', 'account', ({ owner, body }) => issue(owner, origin(body.world)))
  async function principal(req, scope) {
    const token = bearer(req)
    let payload
    try {
      ;({ payload } = await jwtVerify(token, verifier, {
        issuer,
        typ,
        algorithms: [algorithm],
        requiredClaims: ['exp', 'aud', 'sub', 'jti', 'scope'],
      }))
    } catch {
      throw new Problem(401, 'Invalid or expired game ticket.')
    }
    const grant = one(
      `SELECT g.* FROM tickets t JOIN grants g USING(subject)
      JOIN sessions s ON s.hash=t.session AND s.player=g.player
      WHERE t.id=? AND g.world=? AND g.subject=? AND s.expires>? AND t.expires>?`,
      payload.jti,
      payload.aud,
      payload.sub,
      Date.now(),
      Date.now(),
    )
    check(grant, 'The player signed out or changed permissions.', 401)
    const from = req.headers.origin
    check(!from || from === client || from === grant.world, 'Wrong game origin.', 403)
    const signed = new Set(payload.scope.split(' '))
    const permitted = JSON.parse(grant.scopes).filter((scope) => signed.has(scope))
    check(permitted.length, 'Permission expired.', 401)
    check(!scope || permitted.includes(scope), 'The player has not granted ' + scope + '.', 403)
    return { ...grant, scopes: permitted }
  }
  function game(verb, path, scope, handler) {
    route(verb, path, 'world', async (ctx) => handler({ ...ctx, grant: await principal(ctx.req, scope) }))
  }
  game('GET', '/v1/player', null, ({ grant }) => {
    const { subject, world, player, scopes } = grant
    const view = { subject, world, issuer, scopes }
    if (scopes.includes('profile')) {
      const { name, color } = profile(store, player)
      view.profile = { name, color }
    }
    return view
  })
  return { game, principal, list, issue, capabilities: { scopes, jwks, algorithm, ticketType: typ } }
}
