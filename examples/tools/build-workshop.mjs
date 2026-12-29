import { mkdir, copyFile, readFile, writeFile, cp, rm, readdir } from 'node:fs/promises'
import { zipSync, strToU8 } from 'fflate'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { packSDK } from '../../tools/pack-sdk.mjs'

process.chdir(fileURLToPath(new URL('../..', import.meta.url)))
const out = 'dist/workshop'
await mkdir(out, { recursive: true })
await build({
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  build: {
    outDir: out + '/editor',
    emptyOutDir: true,
    lib: {
      entry: 'examples/workshop/site/app.js',
      name: 'DoorWorkshop',
      formats: ['iife'],
      fileName: () => 'editor.js',
      cssFileName: 'editor',
    },
  },
})
await copyFile('examples/workshop/site/index.html', out + '/editor/index.html')
await packSDK(out + '/editor')
await copyFile('examples/workshop/site/room.html', out + '/editor/room.html')
await build({
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  build: {
    outDir: out + '/editor',
    emptyOutDir: false,
    lib: { entry: 'examples/workshop/site/room.js', name: 'MarketRoom', formats: ['iife'], fileName: () => 'room.js' },
    minify: true,
    chunkSizeWarningLimit: 750,
  },
})
const licenses = await Promise.all(
  ['Manrope', 'Plex'].map((id) => readFile('docs/assets/' + id + '-LICENSE.txt', 'utf8')),
)
licenses.push('Door\n' + (await readFile('sdk/LICENSE', 'utf8')))
await writeFile(
  out + '/editor/licenses.txt',
  [
    ...licenses,
    await readFile('node_modules/fflate/LICENSE', 'utf8'),
    await readFile('node_modules/three/LICENSE', 'utf8'),
  ].join('\n\n'),
)

// Bundle the preview from the same source files we put in the download.
// No game code from a project or submitted file runs during the build.
const template = out + '/starter'
await rm(template, { recursive: true, force: true })
await cp('examples/workshop/starter', template, { recursive: true })
await mkdir(template + '/door/sdk', { recursive: true })
for (const name of ['plot', 'workshop', 'links', 'three', 'geometry', 'door', 'arch']) {
  for (const ext of ['.js', '.d.ts'])
    await copyFile('sdk/' + name + ext, template + '/door/sdk/' + name + ext)
}
for (const name of ['art', 'models']) {
  await copyFile('examples/market/play/' + name + '.js', template + '/door/' + name + '.js')
}
await copyFile('node_modules/three/LICENSE', template + '/Three-LICENSE.txt')
await copyFile('sdk/LICENSE', template + '/Door-LICENSE.txt')
await build({
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  build: {
    outDir: out + '/preview',
    emptyOutDir: true,
    lib: {
      entry: template + '/preview.js',
      formats: ['iife'],
      name: 'DoorPreview',
      fileName: () => 'preview.js',
    },
    minify: true,
    chunkSizeWarningLimit: 750,
  },
})

if (!process.argv.includes('--editor')) {
  for (const [root, name] of [
    ['browser', 'viewer'],
    ['examples/market/play', 'play'],
  ]) {
    await build({
      root,
      configFile: false,
      publicDir: false,
      base: './',
      logLevel: 'warn',
      build: {
        outDir: fileURLToPath(new URL('../../' + out + '/' + name, import.meta.url)),
        emptyOutDir: true,
        chunkSizeWarningLimit: 750,
      },
    })
  }
  const code = await Promise.all(
    ['three/LICENSE', '@simplewebauthn/browser/LICENSE.md'].map((file) =>
      readFile('node_modules/' + file, 'utf8'),
    ),
  )
  await writeFile(out + '/game-licenses.txt', [...licenses, ...code].join('\n\n'))
  const files = { 'licenses.txt': strToU8([...licenses, ...code].join('\n\n')) }
  for (const folder of ['viewer', 'play']) {
    for (const file of await readdir(out + '/' + folder, { recursive: true, withFileTypes: true })) {
      if (!file.isFile()) continue
      const path = file.parentPath + '/' + file.name
      const name = path.slice((out + '/' + folder + '/').length).replaceAll('\\', '/')
      files[(folder === 'viewer' ? '' : 'play/') + name] = await readFile(path)
    }
  }
  for (const name of ['serve.mjs', 'README.md', '_headers'])
    files[name] = await readFile('examples/market/site/' + name)
  await writeFile(out + '/editor/game-template.zip', zipSync(files))
}
