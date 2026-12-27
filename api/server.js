import { parties } from './party.js'
import { login } from './login.js'
import { games } from './games.js'
import { grants } from './grants.js'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { origin, router, store as openStore } from './core.js'
import { authentication } from './auth.js'

export async function provider({
  client = 'http://localhost:8080',
  issuer = 'http://localhost:8084',
  file = ':memory:',
  gameKeys = {},
  redirects = [],
} = {}) {
  origin(client)
  origin(issuer)
  const store = openStore(file)
  const { route, handler } = router({ client, store })
  const app = { route, client, issuer, store, gameKeys }
  const auth = authentication(app)
  const access = await grants(app)
  games(app, access)
  login(app, access, redirects)
  const capabilities = {
    protocol: 'door-identity/1',
    issuer,
    client,
    methods: auth.methods,
    party: '/v1/party',
    ...access.capabilities,
  }
  route('GET', '/health', 'public', () => ({ ok: true }))
  route('GET', '/.well-known/door-provider.json', 'public', () => capabilities)
  route('GET', '/', 'public', () => ({ name: 'Door', discovery: '/.well-known/door-provider.json' }))
  const server = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, handler)
  const endParties = parties(server, app)
  server.on('close', () => store.db.close())
  return { server, capabilities, endParties }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077)
  const env = process.env
  const { server, capabilities, endParties } = await provider({
    file: env.DOOR_DB || 'data/door.sqlite',
    client: env.DOOR_CLIENT,
    issuer: env.DOOR_ISSUER,
    gameKeys: JSON.parse(env.DOOR_GAME_KEYS || '{}'),
    redirects: JSON.parse(env.DOOR_REDIRECTS || '[]'),
  })
  server.listen(Number(env.PORT || 8084), env.HOST || '127.0.0.1', () => {
    console.log('Door provider', capabilities.issuer, 'for', capabilities.client)
  })
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.on(signal, () => {
      endParties()
      server.close()
    })
}
