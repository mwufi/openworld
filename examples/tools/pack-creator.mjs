// Build from this checkout and a fresh sample. Never read the live database,
// project directories, browser storage or an operator's environment.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { starterFiles, starterManifest } from '../../tools/create-world.mjs'
import { Repository } from '../workshop/repository.js'
import { editorFiles, portable } from '../workshop/site.js'
import { playableFile } from '../workshop/site/game-file.js'
import { starter } from '../workshop/starter.js'
import heights from '../market/neon-heights.json' with { type: 'json' }

process.chdir(fileURLToPath(new URL('../..', import.meta.url)))
const dir = 'dist/workshop'
const repo = new Repository(':memory:', { now: () => 0 })
const market = repo.read('market')
repo.close()
const editor = editorFiles(dir)
const studio = portable(editor, market)
const game = playableFile(editor.room, heights)
const files = {
  'Start here.txt': readFileSync('examples/workshop/creator-kit.txt'),
  'Door-Workshop.html': strToU8(studio),
  'Play-Neon-Heights.html': strToU8(game),
  'neon-heights.json': readFileSync('examples/market/neon-heights.json'),
  'door.tgz': readFileSync(dir + '/editor/door.tgz'),
  'SDK.md': readFileSync('sdk/README.md'),
  'LICENSING.md': strToU8(
    readFileSync('LICENSING.md', 'utf8').replace(/\]\(([^):]+)\)/g, (_, path) => {
      const action = path.endsWith('/') ? 'tree' : 'blob'
      return '](https://github.com/mwufi/openworld/' + action + '/main/' + path + ')'
    }),
  ),
  'sdk/LICENSE': readFileSync('sdk/LICENSE'),
}

const pier = starterFiles('http://localhost:8080')
pier['.well-known/door.json'] = JSON.stringify(starterManifest('http://localhost:8083/'), null, 2) + '\n'
for (const [name, text] of Object.entries(pier)) files['Pier/' + name] = strToU8(text)
const district = starter(dir, 'http://localhost:8087')(market)
for (const [name, bytes] of Object.entries(unzipSync(district))) files['Market/' + name] = bytes

writeFileSync('dist/Door-Workshop.html', studio)
writeFileSync('dist/Door-creator-kit.zip', zipSync(files, { level: 6 }))
console.log('Open dist/Door-Workshop.html or unpack dist/Door-creator-kit.zip.')
