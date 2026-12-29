// Ship the original two-site demo and the independent Door games separately.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

process.chdir(fileURLToPath(new URL('../../dist/', import.meta.url)))
copyFileSync('../examples/tools/serve.py', 'serve.py')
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

https://github.com/mwufi/openworld/blob/main/docs/doorway-1.md
`,
)
execFileSync('zip', ['-qr', '-FS', 'OpenWorld-sites.zip', 'coast', 'garden', 'serve.py', 'Start here.txt'])

// The independent guest sites use the same origins as the Compose build.
const { client, api } = JSON.parse(readFileSync('sites/browser/client.json', 'utf8'))
if (api) throw Error('Build the guest edition with npm run bundle before packaging.')
copyFileSync('../tools/serve-sites.py', 'sites/serve-sites.py')
writeFileSync(
  'sites/Start here.txt',
  `Door

Extract the whole folder. In a terminal here, run

    python3 serve-sites.py --open

On Windows use py serve-sites.py --open. If your browser doesn't open,
visit ${client}/ in a browser with WebGL 2.
The four addresses printed in the terminal must be free on your machine.
If the Compose demo is already running, use its addresses instead.

Hold W through both arches. Drag to look, use A and D to steer, and
press T to turn around. Try E and V in every game. Press H for help.
Press Ctrl+C in the terminal to stop the four local sites.

Your guest profile and progress stay in this browser. This archive
doesn’t include the optional account and party service. To run
everything with Docker Compose, see https://github.com/mwufi/openworld.

Use the contents of each game's folder for independent hosting.
Include the hidden .well-known directory. The links point to local
addresses until you configure the origins for your deployment.

https://github.com/mwufi/openworld/blob/main/PROTOCOL.md
`,
)
execFileSync(
  'zip',
  [
    '-qr',
    '-FS',
    '../Door-sites.zip',
    'browser',
    'garden',
    'coast',
    'rally',
    'serve-sites.py',
    'Start here.txt',
  ],
  { cwd: 'sites' },
)
