// Run with Node 24. For deployment upload only the static site files.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const paths = new Map([
  ['/', 'index.html'],
  ['/play/', 'play/index.html'],
  ['/play/draw.js', 'play/draw.js'],
  ['/play/main.js', 'play/main.js'],
  ['/.well-known/door.json', '.well-known/door.json'],
  ['/sdk/door.js', 'sdk/door.js'],
  ['/sdk/geometry.js', 'sdk/geometry.js'],
  ['/Door-LICENSE.txt', 'Door-LICENSE.txt'],
])
const types = {
  html: 'text/html',
  js: 'text/javascript',
  json: 'application/json',
  txt: 'text/plain',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  mp4: 'video/mp4',
  webm: 'video/webm',
}

export function server() {
  return createServer(async (req, res) => {
    const url = req.url.split('?')[0]
    const clip = /^\/[\w-]{1,60}\/(?:cover\.(?:jpg|png|webp|avif)|tour\.(?:mp4|webm))$/.test(url)
    const file = clip ? url.slice(1) : paths.get(url)
    if (!file) return res.writeHead(404).end()
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return res.writeHead(405).end()
    try {
      const data = await readFile(new URL(file, import.meta.url))
      const type = types[file.split('.').at(-1)]
      res.setHeader('X-Content-Type-Options', 'nosniff')
      if (type === 'application/json' || clip) res.setHeader('Access-Control-Allow-Origin', '*')
      if (req.method === 'OPTIONS') return res.writeHead(204).end()
      res.setHeader('Content-Type', type + (clip ? '' : '; charset=utf-8'))
      res.setHeader('Content-Length', data.length)
      res.setHeader('Cache-Control', 'no-cache')
      res.end(req.method === 'HEAD' ? undefined : data)
    } catch {
      res.writeHead(404).end()
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 8086)
  server().listen(port, '127.0.0.1', () =>
    console.log('Play at http://localhost:' + port + '/ and select Open in Door.'),
  )
}
