import { mkdir, copyFile, readFile, writeFile, cp, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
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
      entry: 'workshop/site/app.js',
      name: 'DoorWorkshop',
      formats: ['iife'],
      fileName: () => 'editor.js',
      cssFileName: 'editor',
    },
  },
})
await copyFile('workshop/site/index.html', out + '/editor/index.html')
const licenses = await Promise.all(
  ['Manrope', 'Plex'].map((id) => readFile('docs/assets/' + id + '-LICENSE.txt', 'utf8')),
)
await writeFile(out + '/editor/licenses.txt', licenses.join('\n\n'))

// Bundle the preview from the same source files we put in the download.
// No game code from a project or submitted file runs during the build.
const template = out + '/starter'
await rm(template, { recursive: true, force: true })
await cp('workshop/starter', template, { recursive: true })
await mkdir(template + '/door/sdk', { recursive: true })
for (const name of ['plot', 'workshop', 'links', 'three', 'geometry', 'door', 'arch']) {
  await copyFile('sdk/' + name + '.js', template + '/door/sdk/' + name + '.js')
}
for (const name of ['art', 'models']) {
  await copyFile('examples/market/play/' + name + '.js', template + '/door/' + name + '.js')
}
await copyFile('node_modules/three/LICENSE', template + '/Three-LICENSE.txt')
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
        outDir: fileURLToPath(new URL('../' + out + '/' + name, import.meta.url)),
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
}
