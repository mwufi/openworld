import { readFileSync, readdirSync } from 'node:fs'
import { join, extname } from 'node:path'
import { webAddress } from '../sdk/links.js'
import { isMarket } from '../examples/market/draw.js'
import { fail } from './validation.js'
import { send, servePublic, cors, httpServer } from './service.js'

export function marketManifest(scene, rally, video) {
  const preview = './preview/' + scene.revision + '/'
  return {
    protocol: 'doorway/2',
    name: [...scene.name].reduce((s, char) => ((s + char).length <= 40 ? s + char : s), '').trim(),
    runtime: './play/',
    color: '#c7ff9c',
    requires: ['webgl2'],
    preview: { poster: preview + 'poster.png', ...(video ? { video: preview + 'tour.mp4' } : {}) },
    start: { x: 6, z: 10.6 },
    entrance: 'station',
    doors: [
      { id: 'station', name: 'Station', x: 6, z: 12, yaw: Math.PI },
      { id: 'rally', name: 'Neon Rally', x: 6, z: -2, href: rally + '/#start' },
    ],
  }
}
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
}
function bundle(dir) {
  const files = new Map()
  for (const name of readdirSync(dir, { recursive: true })) {
    const type = mime[extname(name)]
    if (type) files.set(name.replaceAll('\\', '/'), { type, bytes: readFileSync(join(dir, name)) })
  }
  return files
}

// A second listener is a separate, read-only origin. The example game
// consumes the same public HTTP project URL that any outside game can use.
export function gameServer({ origin, provider, viewer, rally, dir, repo, media }) {
  for (const value of [origin, provider, viewer, rally]) {
    if (webAddress(value, provider).origin !== value) throw Error('Configure game sites as bare origins.')
  }
  if (new Set([origin, provider, viewer, rally]).size !== 4)
    throw Error('Use a separate origin for the game, Workshop, viewer and Rally.')
  const viewerFiles = bundle(join(dir, 'viewer')),
    playFiles = bundle(join(dir, 'play'))
  const licenses = readFileSync(join(dir, 'game-licenses.txt'))
  return httpServer((req, res) => {
    if (req.headers.host !== new URL(origin).host) fail(421, 'host', 'Use the configured game address.')
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) fail(405, 'method', 'Read only.')
    const path = new URL(req.url, origin).pathname
    if (path === '/') return res.writeHead(302, { Location: '/p/market/' }).end()
    if (path === '/licenses.txt') return send(req, res, 200, licenses, 'text/plain')
    const match = /^\/p\/(market|[\w-]{16})\/(.*)$/.exec(path)
    if (!match) fail(404, 'game', 'Unknown game.')
    const [, id, page] = match
    const preview = /^preview\/(\d{1,10})\/(poster\.png|tour\.mp4)$/.exec(page)
    if (preview)
      return servePublic(req, res, repo, id, { revision: Number(preview[1]), file: preview[2] }, media)
    const home = origin + '/p/' + id + '/'
    if (page === '.well-known/door.json' || page === 'client.json' || page === 'game.json') {
      cors(res)
      if (req.method === 'OPTIONS') return res.writeHead(204).end()
      const scene = repo.read(id)
      if (!isMarket(scene.kit) || scene.kit.meters !== 2)
        fail(404, 'kit', 'This game needs the Night Market kit.')
      const manifest = marketManifest(scene, rally, media.offersVideo(scene))
      const data =
        page === 'client.json'
          ? {
              site: true,
              api: null,
              client: viewer,
              home,
              lightweight: { href: rally + '/', name: 'Neon Rally' },
              worlds: [
                { name: manifest.name, href: home },
                { name: 'Neon Rally', href: rally + '/' },
              ],
            }
          : page === 'game.json'
            ? { project: provider + '/v1/projects/' + id + '/revisions/' + scene.revision }
            : manifest
      return send(req, res, 200, data, 'application/json', true)
    }
    const runtime = page.startsWith('play/')
    const file = (runtime ? playFiles : viewerFiles).get((runtime ? page.slice(5) : page) || 'index.html')
    if (!file) fail(404, 'file', 'Game file unavailable.')
    if (!runtime) res.setHeader('Content-Security-Policy', "frame-ancestors 'none'")
    return send(req, res, 200, file.bytes, file.type, true)
  })
}
