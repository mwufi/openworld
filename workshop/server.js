import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Repository } from './repository.js'
import { service } from './service.js'

const { env } = process
const data = env.DOOR_DATA || fileURLToPath(new URL('./data', import.meta.url))
const host = env.HOST || '127.0.0.1'
const port = Number(env.PORT || 8087)
const origin = env.WORKSHOP_ORIGIN || 'http://localhost:' + port
mkdirSync(data, { recursive: true, mode: 0o700 })
const repo = new Repository(join(data, 'workshop.sqlite'))
const server = service({
  repo,
  origin,
  allowLocal: env.WORKSHOP_DEMO === '1',
  adminKey: env.WORKSHOP_ADMIN_KEY,
})
server.listen(port, host, () => console.log('Door Workshop listening at ' + origin))
const timer = setInterval(() => repo.prune(), 3600000)
timer.unref()
function shutdown() {
  clearInterval(timer)
  server.close(() => repo.close())
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
