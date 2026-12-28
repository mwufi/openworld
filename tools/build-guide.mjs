import { cpSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'
import { starterFiles } from './create-world.mjs'
import { packSDK } from './pack-sdk.mjs'

// The unbuilt site works as static HTML. Add the ZIP button to the local
// demo and downloadable guide, always using this checkout's actual SDK.
export async function buildGuide(dir, client, rally, { editor, market } = {}) {
  cpSync('docs', dir, { recursive: true })
  // A downloaded guide links to setup instructions. A running stack can
  // take the developer straight into the editor or the published game.
  for (const name of ['index.html', 'platform/index.html']) {
    const path = dir + '/' + name
    let source = readFileSync(path, 'utf8')
    for (const [id, href, label] of [
      ['editor', editor, 'Open Workshop ↗'],
      ['market', market, 'Play Night Market ↗'],
    ]) {
      if (href)
        source = source.replace(
          new RegExp('data-service="' + id + '" href="[^"]+">[^<]+'),
          () =>
            'data-service="' +
            id +
            '" href="' +
            href +
            '" target="_blank" rel="noopener noreferrer">' +
            label,
        )
    }
    writeFileSync(path, source)
  }
  const assets = dir + '/assets'
  await packSDK(assets)
  copyFileSync('node_modules/fflate/LICENSE', assets + '/fflate-LICENSE.txt')
  await build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    define: { __DOOR_FILES__: JSON.stringify(starterFiles(client)) },
    build: {
      lib: {
        entry: 'tools/pack-starter.js',
        name: 'DoorStarter',
        formats: ['iife'],
        fileName: () => 'starter.js',
      },
      outDir: assets,
      emptyOutDir: false,
    },
  })
  const start = dir + '/start/index.html'
  const html = readFileSync(start, 'utf8')
    .replace(
      /data-sdk href="[^"]+">[^<]+/,
      'data-sdk href="../assets/door.tgz" download="door.tgz">Download the SDK',
    )
    .replace('<!-- starter bundle -->', '<script src="../assets/starter.js" defer></script>')
    .replaceAll('http://localhost:8083/#start', rally + '#start')
  writeFileSync(start, html)

  // Bundle the evidence and example together so the ZIP also works over file://.
  const study = dir + '/platform'
  await build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    build: {
      lib: {
        entry: 'docs/platform/explorer.js',
        name: 'PlatformStudy',
        formats: ['iife'],
        fileName: () => 'study.js',
      },
      outDir: study,
      emptyOutDir: false,
    },
  })
  const page = study + '/index.html'
  writeFileSync(
    page,
    readFileSync(page, 'utf8').replace('type="module" src="./explorer.js"', 'src="./study.js"'),
  )
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await buildGuide('dist/guide', 'http://localhost:8080', 'http://localhost:8083/')
}
