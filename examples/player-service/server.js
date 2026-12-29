import { parties } from './party.js'
import { service } from './app.js'
import { store as openStore } from './sqlite.js'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

export async function provider({
  client = 'http://localhost:8080',
  issuer = 'http://localhost:8084',
  file = ':memory:',
  gameKeys = {},
  redirects = [],
  signups,
} = {}) {
  const store = openStore(file)
  const app = { client, issuer, store, gameKeys, redirects, signups, party: true }
  const { handler, capabilities } = await service(app)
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
