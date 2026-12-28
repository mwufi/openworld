import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises'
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
