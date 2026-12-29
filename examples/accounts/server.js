// A complete game server: static files, the Door middleware and two routes.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { doorAccounts } from './accounts.js'
import { sqliteStore } from './store.js'

const files = new Map([
  ['/.well-known/door.json', 'game/.well-known/door.json'],
  ['/play/', 'game/play/index.html'],
  ['/play/main.js', 'game/play/main.js'],
  ['/play/player.js', 'game/play/player.js'],
  ['/play/draw.js', '../hello/play/draw.js'],
  ['/sdk/door.js', '../../sdk/door.js'],
  ['/sdk/geometry.js', '../../sdk/geometry.js'],
])
const types = { html: 'text/html', js: 'text/javascript', json: 'application/json' }

export function gameServer({ issuer, world, secret, store }) {
  const door = doorAccounts({ issuer, world, secret, store })
  const json = (res, body) => {
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    res.end(JSON.stringify(body))
  }
  // In Express these are app.get('/me', door.required, ...) and so on.
  const routes = {
    'GET /me': (req, res) => json(res, req.player),
    'POST /coins': (req, res) => json(res, store.addCoin(req.player.id)),
  }
  return createServer((req, res) =>
    door.middleware(req, res, async (error) => {
      if (error) {
        console.error('Request failed', error)
        return res.writeHead(500).end()
      }
      const path = req.url.split('?')[0]
      const route = routes[req.method + ' ' + path]
      if (route) return door.required(req, res, () => route(req, res))
      const file = files.get(path)
      if (!file || req.method !== 'GET') return res.writeHead(404).end()
      const type = types[file.split('.').at(-1)]
      if (type === types.json) res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Content-Type', type + '; charset=utf-8')
      res.setHeader('Cache-Control', 'no-cache')
      res.end(await readFile(new URL(file, import.meta.url)))
    }),
  )
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { env } = process
  const port = Number(env.PORT || 8089)
  const world = env.GAME_ORIGIN || 'http://localhost:' + port
  if (!env.GAME_SECRET) console.log('No GAME_SECRET set, so sessions and guests end when this stops.')
  gameServer({
    world,
    issuer: env.DOOR_ISSUER || 'http://localhost:8084',
    secret: env.GAME_SECRET || randomBytes(32).toString('hex'),
    store: sqliteStore(env.GAME_DB || 'players.sqlite'),
  }).listen(port, env.HOST || '127.0.0.1', () => console.log('Paste ' + world + '/ in Door.'))
}
