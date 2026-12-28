// The CLI and the guide package the same small, independent game.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseManifest } from '../browser/manifest.js'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
export function starterManifest(rally) {
  return {
    protocol: 'doorway/2',
    name: 'Pier',
    runtime: './play/',
    start: { z: 4, yaw: Math.PI },
    doors: [{ id: 'pier' }, { id: 'exit', z: 8, yaw: Math.PI, href: rally + '#start' }],
  }
}

export function starterFiles(client) {
  const files = {}
  for (const name of ['index.html', 'play/index.html', 'play/main.js', 'README.md', 'serve.mjs']) {
    files[name] = read('examples/starter/' + name)
  }
  files['play/main.js'] = files['play/main.js'].replace('http://localhost:8080/', () => client + '/')
  for (const name of ['sdk/door.js', 'sdk/geometry.js']) files[name] = read(name)
  files['Door-LICENSE.txt'] = read('sdk/LICENSE')
  files['play/draw.js'] = read('examples/hello/play/draw.js')
  return files
}

export function createWorld(directory, manifest, client) {
  const info = parseManifest(manifest, 'http://localhost:8086/')
  if (!info.doors.some(({ id }) => id === 'pier') || !info.doors.some(({ id }) => id === 'exit'))
    throw Error('Supply a manifest from the Door guide, with pier and exit doors.')
  const files = starterFiles(client)
  files['.well-known/door.json'] = JSON.stringify(manifest, null, 2) + '\n'
  // Require a new directory and never replace an existing project.
  mkdirSync(directory)
  for (const [name, text] of Object.entries(files)) {
    const path = join(directory, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text, { flag: 'wx' })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [directory, path] = process.argv.slice(2)
    if (!directory) throw Error('Choose a new folder, for example npm run create:world -- ../pier')
    const client = 'http://localhost:' + (Number(process.env.BROWSER_PORT) || 8080)
    const rally = 'http://localhost:' + (Number(process.env.RALLY_PORT) || 8083) + '/'
    const manifest = path ? JSON.parse(readFileSync(path, 'utf8')) : starterManifest(rally)
    createWorld(resolve(directory), manifest, client)
    console.log('Created ' + manifest.name + ' in ' + resolve(directory))
    console.log('Run node serve.mjs there, then visit http://localhost:8086/')
  } catch (error) {
    console.error(error.code === 'EEXIST' ? 'That path already exists. Choose a new folder.' : error.message)
    process.exitCode = 1
  }
}
