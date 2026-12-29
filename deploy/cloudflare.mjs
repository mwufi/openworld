// Publish the viewer, its sign-in service and three sample games to Cloudflare
// Workers. Set DOOR_GUEST_ONLY=1 to leave out the service.
// Each game stays on its own origin, as the protocol requires.
//   node deploy/cloudflare.mjs            build and deploy
//   node deploy/cloudflare.mjs --prepare  only write dist/cloudflare/
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const { env } = process
const guestOnly = env.DOOR_GUEST_ONLY === '1'
const prepareOnly = process.argv.includes('--prepare')
const wrangler = 'wrangler@4.177.0'
const compatibility = '2026-12-01'
const maxAsset = 25 * 1024 * 1024
// The viewer goes last so it never points at games that aren't up yet.
const names = {
  ...(guestOnly ? {} : { api: 'door-players' }),
  garden: 'door-garden',
  coast: 'door-coast',
  rally: 'door-rally',
  browser: 'door-viewer',
}

async function workersDomain() {
  const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account } = env
  if (!token || !account) throw Error('Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.')
  const response = await fetch(
    'https://api.cloudflare.com/client/v4/accounts/' + account + '/workers/subdomain',
    { headers: { Authorization: 'Bearer ' + token } },
  )
  const { result, errors } = await response.json()
  if (!result?.subdomain)
    throw Error(
      'Could not read the workers.dev subdomain. Open Workers & Pages in the Cloudflare dashboard once to create it. ' +
        JSON.stringify(errors),
    )
  return result.subdomain + '.workers.dev'
}

const origins = {}
const missing = Object.keys(names).filter((id) => !env[id.toUpperCase() + '_ORIGIN'])
const domain = missing.length ? await workersDomain() : null
for (const [id, name] of Object.entries(names))
  origins[id] = env[id.toUpperCase() + '_ORIGIN'] || 'https://' + name + '.' + domain

// Travel parties need long-lived sockets, which this deployment doesn't host.
execFileSync('node', ['tools/build-sites.mjs'], {
  stdio: 'inherit',
  env: {
    ...env,
    DOOR_PARTIES: '0',
    ...Object.fromEntries(
      Object.entries(origins).map(([id, origin]) => [id.toUpperCase() + '_ORIGIN', origin]),
    ),
  },
})

rmSync('dist/cloudflare', { recursive: true, force: true })
for (const [id, name] of Object.entries(names)) {
  const dir = 'dist/cloudflare/' + id
  if (id === 'api') {
    mkdirSync(dir, { recursive: true })
    const config = {
      name,
      main: '../../../deploy/player-worker.js',
      compatibility_date: compatibility,
      compatibility_flags: ['nodejs_compat'],
      workers_dev: true,
      preview_urls: false,
      durable_objects: { bindings: [{ name: 'PLAYERS', class_name: 'Players' }] },
      // This holds every account. Never rename the class or remove this entry.
      migrations: [{ tag: 'v1', new_sqlite_classes: ['Players'] }],
      vars: {
        DOOR_CLIENT: origins.browser,
        DOOR_ISSUER: origins.api,
        DOOR_REDIRECTS: JSON.stringify([origins.rally + '/club/']),
      },
    }
    writeFileSync(dir + '/wrangler.json', JSON.stringify(config, null, 2) + '\n')
    continue
  }
  const site = dir + '/site'
  cpSync('dist/sites/' + id, site, { recursive: true })
  const config = {
    name,
    compatibility_date: compatibility,
    workers_dev: true,
    preview_urls: false,
    assets: { directory: './site' },
  }
  const engine = site + '/play/world.wasm'
  if (existsSync(engine) && statSync(engine).size > maxAsset) {
    writeFileSync(engine + '.gz', gzipSync(readFileSync(engine), { level: 9 }))
    rmSync(engine)
    copyFileSync('deploy/wasm-worker.js', dir + '/worker.js')
    config.main = './worker.js'
    config.assets.binding = 'ASSETS'
  }
  // The same rules as tools/site.conf. Only /play/ may be framed.
  writeFileSync(
    site + '/_headers',
    ['/.well-known/door.json', '/sdk/*', '/preview/*']
      .map((path) => path + '\n  Access-Control-Allow-Origin: *\n')
      .concat(
        ['/', '/authorize', '/authorize.html'].map(
          (path) => path + "\n  Content-Security-Policy: frame-ancestors 'none'\n",
        ),
      )
      .join('\n'),
  )
  writeFileSync(dir + '/wrangler.json', JSON.stringify(config, null, 2) + '\n')
}

if (!prepareOnly) {
  for (const id of Object.keys(names))
    execFileSync(
      'npx',
      ['--yes', wrangler, 'deploy', '--config', 'dist/cloudflare/' + id + '/wrangler.json'],
      {
        stdio: 'inherit',
      },
    )
  console.log('Door is live at ' + origins.browser)
}
