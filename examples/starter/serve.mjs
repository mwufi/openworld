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
])

export function server() {
  return createServer(async (req, res) => {
    const file = paths.get(req.url.split('?')[0])
    if (!file) return res.writeHead(404).end()
    try {
      const data = await readFile(new URL(file, import.meta.url))
      const type = file.endsWith('.html')
        ? 'text/html'
        : file.endsWith('.json')
          ? 'application/json'
          : 'text/javascript'
      if (type === 'application/json') res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Content-Type', type + '; charset=utf-8')
      res.setHeader('Cache-Control', 'no-cache')
      res.end(data)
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
