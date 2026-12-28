import { defineConfig } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'

export default defineConfig({
  base: './',
  publicDir: false,
  build: { outDir: 'dist/coast', assetsInlineLimit: 100000, chunkSizeWarningLimit: 800 },
  plugins: [
    {
      name: 'coast-licenses',
      writeBundle() {
        const files = ['three', '@fontsource-variable/manrope', '@fontsource/ibm-plex-mono']
        writeFileSync(
          'dist/coast/licenses.txt',
          files
            .map((name) => name + '\n' + readFileSync('node_modules/' + name + '/LICENSE', 'utf8'))
            .concat('Door SDK only\n' + readFileSync('sdk/LICENSE', 'utf8'))
            .join('\n\n'),
        )
      },
    },
  ],
})
