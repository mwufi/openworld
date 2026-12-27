// Optional standalone sign-in for existing websites. No game runtime,
// embedding, package manager or client secret required.
function endpoint(value) {
  const url = new URL(value)
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  )
    throw Error('Use HTTPS or localhost.')
  if (url.password || url.username) throw Error('Invalid sign-in endpoint.')
  return url
}
const encode = (bytes) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
const nonce = () => encode(crypto.getRandomValues(new Uint8Array(32)))
const options = { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store' }

export function signInWithDoor(issuer) {
  if (endpoint(issuer).origin !== issuer) throw Error('Use the provider origin.')
  const client_id = location.origin
  const redirect_uri = client_id + location.pathname
  const key = 'door.pkce:' + issuer + location.pathname
  return {
    async begin() {
      const res = await fetch(issuer + '/.well-known/oauth-authorization-server', options)
      if (!res.ok) throw Error('Couldn’t load the sign-in service.')
      const info = await res.json()
      if (info.issuer !== issuer || info.token_endpoint !== issuer + '/oauth/token')
        throw Error('Unexpected sign-in service.')
      const target = endpoint(info.authorization_endpoint)
      const state = nonce(),
        verifier = nonce()
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
      target.search = new URLSearchParams({
        client_id,
        redirect_uri,
        state,
        response_type: 'code',
        scope: 'identity',
        code_challenge_method: 'S256',
        code_challenge: encode(new Uint8Array(hash)),
      })
      sessionStorage.setItem(key, JSON.stringify({ state, verifier, expires: Date.now() + 600000 }))
      location.assign(target)
    },
    async finish() {
      const params = new URLSearchParams(location.search)
      if (!params.has('code') && !params.has('error')) return null
      history.replaceState(null, '', location.pathname)
      const pending = JSON.parse(sessionStorage.getItem(key) || 'null')
      if (
        !pending ||
        pending.expires < Date.now() ||
        pending.state !== params.get('state') ||
        new Set(params.keys()).size !== params.size ||
        params.get('iss') !== issuer
      )
        throw Error('Sign-in expired. Start again.')
      sessionStorage.removeItem(key)
      if (params.has('error')) throw Error('Sign-in canceled.')
      const reply = await fetch(issuer + '/oauth/token', {
        ...options,
        method: 'POST',
        body: new URLSearchParams({
          client_id,
          redirect_uri,
          grant_type: 'authorization_code',
          code: params.get('code'),
          code_verifier: pending.verifier,
        }),
      })
      if (!reply.ok) throw Error('This sign-in link expired. Start again.')
      const { access_token: ticket } = await reply.json()
      const view = await fetch(issuer + '/v1/player', {
        ...options,
        headers: { Authorization: 'Bearer ' + ticket },
      })
      if (!view.ok) throw Error('Couldn’t verify this player.')
      const player = await view.json()
      if (
        player.issuer !== issuer ||
        player.world !== client_id ||
        !player.subject ||
        player.scopes?.join(' ') !== 'identity'
      )
        throw Error('Unexpected player ticket.')
      // A backend must verify the ticket itself before creating its own session.
      return { issuer, subject: player.subject, ticket }
    },
  }
}
