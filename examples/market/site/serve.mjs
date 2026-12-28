// A loopback test server for this exported game. Needs only Node 24.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const types = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  json: 'application/json',
  woff2: 'font/woff2',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  mp4: 'video/mp4',
  webp: 'image/webp',
}
const allowed =
  /^\/(?:index\.html|play\/index\.html|(?:play\/)?assets\/[\w.-]+|preview\/\d+\/(?:poster\.png|tour\.mp4)|\.well-known\/door\.json|game\.json|client\.json)$/

export function server() {
  return createServer(async (req, res) => {
    let path = req.url.split('?')[0]
    if (path === '/' || path === '/play/') path += 'index.html'
    const type = types[path.split('.').at(-1)]
    const clip = /^\/[\w-]{1,60}\/(?:cover\.jpg|tour\.mp4)$/.test(path)
    if ((!clip && !allowed.test(path)) || typeof type !== 'string') return res.writeHead(404).end()
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return res.writeHead(405).end()
    if (path === '/index.html') res.setHeader('Content-Security-Policy', "frame-ancestors 'none'")
    if (clip || path === '/.well-known/door.json' || path.startsWith('/preview/')) {
      res.setHeader('Access-Control-Allow-Origin', '*')
    }
    if (req.method === 'OPTIONS') return res.writeHead(204).end()
    try {
      const data = await readFile(new URL('.' + path, import.meta.url))
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length, 'Cache-Control': 'no-cache' })
      res.end(req.method === 'HEAD' ? undefined : data)
    } catch {
      res.writeHead(404).end()
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 8090)
  server().listen(port, '127.0.0.1', () => console.log('Play at http://localhost:' + port + '/'))
}
