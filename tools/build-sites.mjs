// Each output is an independently hostable static site with a guest viewer.
// The neutral browser only gets a starting URL and a few bookmarks.
import { cpSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { address, parseManifest } from '../browser/manifest.js'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const { env } = process
const read = (file) => readFileSync(file, 'utf8')
const save = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + '\n')
const games = ['garden', 'coast', 'rally']
const url = (id, port) => {
  const key = id.toUpperCase()
  const supplied = env[key + '_ORIGIN']
  const value = supplied || 'http://localhost:' + (env[key + '_PORT'] || port)
  if (address(value).origin !== value) throw Error('Use an origin without a trailing slash for ' + key + '.')
  return value
}
const client = url('browser', 8080)
const api = env.DOOR_GUEST_ONLY === '1' ? null : url('api', 8084)
const editor = api && (env.WORKSHOP_ORIGIN || env.WORKSHOP_PORT) ? url('workshop', 8087) + '/' : null
const market = api && (env.MARKET_ORIGIN || env.MARKET_PORT) ? url('market', 8088) + '/p/market/' : null
const sites = Object.fromEntries(games.map((id, i) => [id, url(id, 8081 + i) + '/']))
const chosen = process.argv.slice(2)
const targets = chosen.length ? chosen : ['browser', ...games]

async function bundle(root, outDir) {
  await build({
    root,
    configFile: false,
    publicDir: false,
    base: './',
    logLevel: 'warn',
    build: {
      rolldownOptions:
        api && root === 'browser' && targets.includes('browser')
          ? {
              input: ['index', 'authorize'].map((page) =>
                fileURLToPath(new URL('../browser/' + page + '.html', import.meta.url)),
              ),
            }
          : {},
      outDir: fileURLToPath(new URL('../' + outDir, import.meta.url)),
      emptyOutDir: true,
      chunkSizeWarningLimit: 800,
    },
  })
}
await bundle('browser', 'dist/viewer')
const licenses = ['@simplewebauthn/browser', '@fontsource-variable/manrope', '@fontsource/ibm-plex-mono']
for (const id of targets) {
  if (![...games, 'browser'].includes(id)) throw Error('Unknown site ' + id)
  const dir = 'dist/sites/' + id
  rmSync(dir, { force: true, recursive: true })
  mkdirSync(dir, { recursive: true })
  cpSync('dist/viewer', dir, {
    recursive: true,
    filter: (p) => id === 'browser' || !p.endsWith('authorize.html'),
  })
  const settings = {
    client,
    api,
    // A player service without WebSockets can't host travel parties.
    ...(env.DOOR_PARTIES === '0' ? { party: false } : {}),
    site: id !== 'browser',
    home: sites[id] || sites.garden,
    lightweight: { href: sites.rally, name: 'Neon Rally' },
    worlds: games.map((g, i) => ({
      href: sites[g],
      name: ['Sky Garden', 'Azure Coast', 'Neon Rally'][i],
      icon: ['moon', 'wave', 'flag'][i],
      color: ['#e8bfff', '#70e6f3', '#ff9fc5'][i],
    })),
  }
  if (id === 'browser') {
    if (editor) settings.workshop = editor
    if (market) settings.worlds.push({ href: market, name: 'Night Market', icon: 'globe', color: '#c7ff9c' })
  }
  save(dir + '/client.json', settings)
  writeFileSync(
    dir + '/licenses.txt',
    [...licenses, ...(id === 'coast' ? ['three'] : [])]
      .map(
        (name) =>
          name +
          '\n' +
          read('node_modules/' + name + '/LICENSE' + (name === '@simplewebauthn/browser' ? '.md' : '')),
      )
      .concat('Door\n' + read('sdk/LICENSE'))
      .join('\n\n'),
  )
  cpSync('sdk', dir + '/sdk', { recursive: true })
  if (id === 'browser') {
    const { buildGuide } = await import('./build-guide.mjs')
    await buildGuide(dir + '/docs', client, sites.rally, { editor, market })
    continue
  }
  mkdirSync(dir + '/.well-known', { recursive: true })
  const manifest = JSON.parse(read('examples/' + id + '/site/door.json'))
  for (const d of manifest.doors) {
    if (!d.href) continue
    const link = new URL(d.href)
    const index = games.findIndex((_, i) => link.origin === 'http://localhost:' + (8081 + i))
    if (index !== -1) d.href = sites[games[index]] + link.hash
  }
  parseManifest(manifest, sites[id])
  save(dir + '/.well-known/door.json', manifest)
  if (manifest.preview) {
    mkdirSync(dir + '/preview')
    copyFileSync('docs/assets/' + (id === 'garden' ? 'sky' : 'azure') + '.webp', dir + '/preview/cover.webp')
    if (manifest.preview.video) copyFileSync('examples/' + id + '/site/tour.mp4', dir + '/preview/tour.mp4')
  }
  if (api && id === 'rally') {
    cpSync('examples/rally/club', dir + '/club', { recursive: true })
    copyFileSync('browser/art/rally.svg', dir + '/club/rally.svg')
  }
  const play = dir + '/play'
  if (id === 'coast') await bundle('examples/coast/site', play)
  else {
    mkdirSync(play, { recursive: true })
    cpSync('examples/' + id + '/site', play, { recursive: true, filter: (p) => !p.endsWith('door.json') })
    if (id === 'rally') save(play + '/rewards.json', { starIssuer: new URL(sites.garden).origin })
    if (id === 'garden') {
      const files = [
        'world.js',
        'world.pck',
        'world.wasm',
        'world.audio.worklet.js',
        'world.audio.position.worklet.js',
        'licenses.txt',
      ]
      for (const file of files) copyFileSync('dist/garden/' + file, play + '/' + file)
    }
  }
}
