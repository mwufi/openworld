import { createRemoteJWKSet, jwtVerify } from 'jose'

// Set the expected provider and game in server configuration. Never choose a
// key server from claims in an incoming token. Cache one verifier per provider.
export function gameVerifier(issuer, world) {
  const keys = createRemoteJWKSet(new URL('/.well-known/jwks.json', issuer))
  return async (ticket) => {
    const { payload } = await jwtVerify(ticket, keys, {
      issuer,
      audience: world,
      algorithms: ['ES256'],
      typ: 'door+jwt',
      requiredClaims: ['sub', 'iat', 'exp', 'jti', 'scope'],
      maxTokenAge: '5m',
    })
    // Map this pair to your account system. Never use a display name as an ID.
    return { issuer: payload.iss, subject: payload.sub, scopes: payload.scope.split(' ') }
  }
}
