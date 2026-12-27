// Keep each deployment root independent. Only the optional local launch
// directory includes both sites.
import { copyFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

process.chdir(fileURLToPath(new URL('../dist/', import.meta.url)))
copyFileSync('../tools/serve.py', 'serve.py')
writeFileSync(
  'Start here.txt',
  `Open World

To run both sites locally, extract this folder and run

    python3 serve.py --open

On Windows you can use py serve.py --open instead.
Press Ctrl+C in the terminal to stop both sites.

Walk with WASD and drag to look. Press E and V on each side of the
arch. On the coast, press Enter after typing on the travel pass. In
the garden, use Space to fly and Shift to descend. T turns you around.
Press L to see both origins or enter a different game URL.

To deploy, upload the contents of coast/ and garden/ separately.
Each index.html goes at the root of its own deployment. Use the
garden page URL in the World URL dialog on the coast.

https://github.com/mwufi/openworld/blob/main/PROTOCOL.md
`,
)
execFileSync('zip', ['-qr', '-FS', 'OpenWorld-sites.zip', 'coast', 'garden', 'serve.py', 'Start here.txt'])
