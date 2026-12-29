import { defineConfig } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Run from the repository root. The page reuses the coast's source.
const root = fileURLToPath(new URL('.', import.meta.url))
const repo = fileURLToPath(new URL('../..', import.meta.url))

export default defineConfig({
  root,
  base: './',
  publicDir: false,
  server: { fs: { allow: [repo] } },
  build: { outDir: repo + 'dist/coast', emptyOutDir: true, assetsInlineLimit: 100000, chunkSizeWarningLimit: 800 },
  plugins: [
    {
      name: 'coast-licenses',
      writeBundle() {
        const files = ['three', '@fontsource-variable/manrope', '@fontsource/ibm-plex-mono']
        writeFileSync(
          'dist/coast/licenses.txt',
          files
            .map((name) => name + '\n' + readFileSync('node_modules/' + name + '/LICENSE', 'utf8'))
            .concat('Door\n' + readFileSync('sdk/LICENSE', 'utf8'))
            .join('\n\n'),
        )
      },
    },
  ],
})
