// Optional public OAuth clients. Embedding a game, opening a link and
// requesting an SDK ticket don't require a registered callback.
import { randomUUID } from 'node:crypto'
import { check, digest, origin, secret } from './core.js'

export function login({ route, client, issuer, store }, access, redirects) {
  const { one, run } = store
  check(Array.isArray(redirects), 'DOOR_REDIRECTS must be a JSON array.')
  const clients = new Map()
  for (const callback of redirects) {
    const url = new URL(callback)
    const world = origin(url.origin)
    check(
      callback === world + url.pathname && world !== client && world !== issuer,
      'Register an exact callback on a game origin without a query or fragment.',
    )
    clients.set(callback, world)
  }
  route('GET', '/.well-known/oauth-authorization-server', 'public', () => ({
    issuer,
    authorization_endpoint: client + '/authorize.html',
    token_endpoint: issuer + '/oauth/token',
    response_types_supported: ['code'],
    scopes_supported: ['identity'],
    grant_types_supported: ['authorization_code'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    authorization_response_iss_parameter_supported: true,
  }))

  function inspect(request) {
    const {
      client_id: world,
      redirect_uri,
      scope,
      response_type,
      state,
      code_challenge_method,
      code_challenge,
    } = request
    check(world && clients.get(redirect_uri) === world, 'This game or its return address isn’t registered.')
    check(response_type === 'code' && scope === 'identity', 'Only sign-in is supported here.')
    check(
      code_challenge_method === 'S256' &&
        typeof code_challenge === 'string' &&
        /^[\w-]{43}$/.test(code_challenge),
      'Use PKCE with S256.',
    )
    check(typeof state === 'string' && /^[\x21-\x7e]{16,512}$/.test(state), 'Use a fresh sign-in state.')
    const response = (params) => redirect_uri + '?' + new URLSearchParams({ ...params, state, iss: issuer })
    return { world, response }
  }

  // Hold only digests of pending codes. Restarting the provider cancels
  // in-flight sign-ins without affecting any approved player accounts.
  const codes = new Map()
  const reap = () => {
    for (const [key, value] of codes) if (value.until <= Date.now()) codes.delete(key)
  }
  route('POST', '/v1/oauth/inspect', 'browser', ({ body }) => {
    const { world, response } = inspect(body)
    return { world, cancel: response({ error: 'access_denied' }) }
  })
  route('POST', '/v1/oauth/approve', 'account', ({ body, owner }) => {
    const { world, response } = inspect(body)
    reap()
    check(codes.size < 2048, 'Please try again shortly.', 429)
    // A previously connected embedded game keeps its subject and scopes.
    // The standalone client always receives only the identity scope.
    const subject = store.write(() => {
      const current = one('SELECT subject,scopes FROM grants WHERE player=? AND world=?', owner.player, world)
      const id = current?.subject || randomUUID()
      const scopes = current ? JSON.parse(current.scopes) : []
      if (!scopes.includes('identity')) {
        scopes.push('identity')
        run(
          `INSERT INTO grants VALUES(?,?,?,?,?)
          ON CONFLICT(player,world) DO UPDATE SET scopes=excluded.scopes,modified=excluded.modified`,
          owner.player,
          world,
          id,
          JSON.stringify(scopes),
          Date.now(),
        )
      }
      return id
    })
    const code = secret()
    codes.set(digest(code), {
      world,
      subject,
      hash: owner.hash,
      uri: body.redirect_uri,
      challenge: body.code_challenge,
      until: Date.now() + 60000,
    })
    return { location: response({ code }) }
  })
  route('POST', '/oauth/token', 'token', async ({ req, body }) => {
    const { grant_type, client_id, redirect_uri, code, code_verifier } = body
    check(grant_type === 'authorization_code', 'unsupported_grant_type')
    check(client_id && clients.get(redirect_uri) === client_id, 'invalid_client')
    check(!req.headers.origin || req.headers.origin === client_id, 'invalid_client', 403)
    check(code && /^[\w.~-]{43,128}$/.test(code_verifier), 'invalid_request')
    reap()
    const key = digest(code)
    const pending = codes.get(key)
    check(
      pending &&
        pending.world === client_id &&
        pending.uri === redirect_uri &&
        digest(code_verifier) === pending.challenge,
      'invalid_grant',
    )
    codes.delete(key)
    const owner = one(
      `SELECT s.* FROM sessions s JOIN grants g ON g.player=s.player
      WHERE s.hash=? AND s.expires>? AND g.subject=? AND g.world=?
      AND EXISTS (SELECT 1 FROM json_each(g.scopes) WHERE value='identity')`,
      pending.hash,
      Date.now(),
      pending.subject,
      client_id,
    )
    check(owner, 'invalid_grant')
    const ticket = await access.issue(owner, client_id, ['identity'])
    return {
      access_token: ticket.token,
      token_type: 'Bearer',
      scope: 'identity',
      expires_in: Math.max(0, Math.floor((ticket.expires - Date.now()) / 1000)),
    }
  })
}
