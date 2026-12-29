import { mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Repository } from './repository.js'
import { service } from './service.js'
import { Media } from './media.js'
import { store } from './objects.js'
import { editor } from './site.js'
import { gameServer } from './game.js'

const { env } = process
const data = env.DOOR_DATA || fileURLToPath(new URL('./data', import.meta.url))
const host = env.HOST || '127.0.0.1'
const port = Number(env.PORT || 8087)
const origin = env.WORKSHOP_ORIGIN || 'http://localhost:' + port
mkdirSync(data, { recursive: true, mode: 0o700 })
const repo = new Repository(join(data, 'workshop.sqlite'))
const media = new Media(repo, store(data), { video: env.WORKSHOP_VIDEO !== '0' })
const dist = fileURLToPath(new URL('../../dist/workshop/', import.meta.url))
const local = env.WORKSHOP_DEMO === '1'
const site = existsSync(join(dist, 'editor/index.html'))
  ? editor(dist, repo, { local, origin, video: media.video, game: env.MARKET_ORIGIN || null })
  : undefined
const server = service({
  repo,
  media,
  origin,
  site,
  allowLocal: local,
  adminKey: env.WORKSHOP_ADMIN_KEY,
})
const game = env.MARKET_ORIGIN
  ? gameServer({
      origin: env.MARKET_ORIGIN,
      provider: origin,
      viewer: env.BROWSER_ORIGIN || 'http://localhost:8080',
      rally: env.RALLY_ORIGIN || 'http://localhost:8083',
      dir: dist,
      repo,
      media,
    })
  : null
game?.listen(Number(env.MARKET_PORT || 8088), host, () =>
  console.log('Night Market listening at ' + env.MARKET_ORIGIN),
)
server.listen(port, host, () => console.log('Door Workshop listening at ' + origin))
function cleanup() {
  repo.prune()
  media.purge().catch(() => console.error('Workshop will retry storage cleanup.'))
}
cleanup()
const timer = setInterval(cleanup, 300000)
timer.unref()
async function shutdown() {
  clearInterval(timer)
  await Promise.all([server, game].filter(Boolean).map((s) => new Promise((resolve) => s.close(resolve))))
  await media.drain()
  repo.close()
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
