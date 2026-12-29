// The service without a runtime. Bring a store and a way to serve requests.
import { login } from './login.js'
import { games } from './games.js'
import { grants } from './grants.js'
import { origin, router } from './core.js'
import { authentication } from './auth.js'

export async function service({ client, issuer, store, gameKeys = {}, redirects = [], signups, party }) {
  origin(client)
  origin(issuer)
  const { route, handler } = router({ client, store })
  const app = { route, client, issuer, store, gameKeys, signups }
  const auth = authentication(app)
  const access = await grants(app)
  games(app, access)
  login(app, access, redirects)
  const capabilities = {
    protocol: 'door-identity/1',
    issuer,
    client,
    methods: auth.methods,
    ...(party ? { party: '/v1/party' } : {}),
    ...access.capabilities,
  }
  route('GET', '/health', 'public', () => ({ ok: true }))
  route('GET', '/.well-known/door-provider.json', 'public', () => capabilities)
  route('GET', '/', 'public', () => ({ name: 'Door', discovery: '/.well-known/door-provider.json' }))
  return { handler, capabilities }
}
