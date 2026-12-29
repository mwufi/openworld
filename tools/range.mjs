// Standalone development server for the shooting range. No npm packages needed.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const files = new Map([
  ['/', 'index.html'],
  ['/.well-known/door.json', '.well-known/door.json'],
  ['/play/', 'play/index.html'],
  ['/play/main.js', 'play/main.js'],
  ['/play/draw.js', 'play/draw.js'],
  ['/play/rules.js', 'play/rules.js'],
  ['/sdk/door.js', '../../sdk/door.js'],
  ['/sdk/geometry.js', '../../sdk/geometry.js'],
])
export function range() {
  return createServer(async (req, res) => {
    const file = files.get(new URL(req.url, 'http://localhost').pathname)
    if (!file) {
      res.writeHead(404).end()
      return
    }
    const type = file.endsWith('.js')
      ? 'text/javascript'
      : file.endsWith('.json')
        ? 'application/json'
        : 'text/html'
    res.setHeader('Content-Type', type + '; charset=utf-8')
    if (type === 'application/json') res.setHeader('Access-Control-Allow-Origin', '*')
    const text = await readFile(new URL('../examples/range/' + file, import.meta.url), 'utf8')
    res.end(text.replaceAll('http://localhost:8083', 'http://localhost:' + (process.env.RALLY_PORT || 8083)))
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.RANGE_PORT || 8089)
  range().listen(port, '127.0.0.1', () => console.log('Paste http://localhost:' + port + '/ in Door.'))
}
