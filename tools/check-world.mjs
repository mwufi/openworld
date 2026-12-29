// Standalone HTTP checks for the common reasons a live door won't open.
// Only the opt-in playtest below executes a trusted local game in Chromium.
import { readPreview } from '../browser/preview.js'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { address, discover } from '../browser/manifest.js'
import { doorURL } from '../sdk/links.js'

export async function checkWorld(value, client, request = fetch) {
  const here = address(value)
  const viewer = address(client).origin
  if (here.origin === viewer) throw Error('Use a game origin separate from the Door browser.')
  const signal = AbortSignal.timeout(14000)
  const info = await discover(here.href, signal, async (url, options) => {
    const result = await request(url, { ...options, headers: { Origin: viewer } })
    const cors = result.headers.get('access-control-allow-origin')
    if (!result.ok) throw Error('HTTP ' + result.status + ' for ' + url)
    if (cors !== '*' && cors !== viewer)
      throw Error('Allow anonymous CORS on ' + url + ' for ' + viewer + '.')
    return result
  })
  if (here.hash && !info.doors.some((d) => d.id === here.hash.slice(1)))
    throw Error('No such entrance ' + here.hash + '.')
  const runtime = await request(info.runtime, {
    signal,
    redirect: 'error',
    credentials: 'omit',
    headers: { Referer: viewer + '/' },
  })
  await runtime.body?.cancel()
  if (!runtime.ok) throw Error('HTTP ' + runtime.status + ' for ' + info.runtime)
  if (!/^(text\/html|application\/xhtml\+xml)\b/i.test(runtime.headers.get('content-type')))
    throw Error('Serve the runtime as an HTML page.')
  const policy = runtime.headers.get('content-security-policy') || ''
  const allowed = policy
    .match(/(?:^|;)\s*frame-ancestors\s+([^;]+)/i)?.[1]
    ?.trim()
    .split(/\s+/)
  if (allowed) {
    if (!allowed.some((source) => source === '*' || source === viewer || source === new URL(viewer).protocol))
      throw Error('Check frame-ancestors on the runtime. Allow ' + viewer + ' explicitly.')
  } else if (/^(deny|sameorigin)$/i.test(runtime.headers.get('x-frame-options') || ''))
    throw Error('X-Frame-Options blocks the runtime in Door.')
  for (const [kind, url] of Object.entries(info.media ?? {})) {
    const response = await request(url, {
      signal,
      credentials: 'omit',
      redirect: 'error',
      headers: { Origin: viewer },
    })
    const cors = response.headers.get('access-control-allow-origin')
    if (cors !== '*' && cors !== viewer) {
      await response.body?.cancel()
      throw Error('Allow anonymous CORS on the preview ' + kind + ' for ' + viewer + '.')
    }
    await readPreview(response, kind)
  }
  return { info, visit: doorURL(here.href, viewer) }
}

const usage = 'npm run check:world -- URL [--json] [--play [--software] [--assets LOCAL_ORIGIN] [--shots FOLDER]]'

// Strip launch parameters even when reporting a plain HTML exit.
function display(href) {
  const url = new URL(href)
  url.search = ''
  if (!/^#[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(url.hash)) url.hash = ''
  return url.href
}

export async function inspectGame(value, client, options = {}) {
  if (options.play) {
    const { local } = await import('./local-viewer.mjs')
    local(value)
    local(client)
  } else if (options.assets || options.software || options.shots)
    throw Error('Use --assets, --software and --shots only with --play.')
  const { info, visit } = await checkWorld(value, client)
  const report = {
    ok: true,
    name: info.name,
    runtime: display(info.runtime),
    requires: info.requires,
    preview: Object.keys(info.media || {}),
    doors: info.doors.map(({ id, href, mode }) =>
      href ? { id, mode: mode || 'live', href: display(href) } : { id, mode: 'arrival' },
    ),
    visit,
  }
  if (options.play) {
    try {
      const { playWorld } = await import('./play-world.mjs')
      report.play = await playWorld(info, value, client, options)
    } catch (error) {
      error.step ??= 'launch'
      throw error
    }
  }
  return report
}

function show(report) {
  const { name, runtime, requires, preview, doors, visit, play } = report
  console.log(name + ' · manifest and runtime headers checked')
  console.log('Runtime', runtime)
  if (requires.length) console.log('Requires', requires.join(', '))
  if (preview.length) console.log('Checked preview', preview.join(' and '))
  for (const d of doors) console.log('  #' + d.id, d.href ? d.mode + ' → ' + d.href : 'arrival only')
  if (play) {
    console.log(play.engine + ' · entered #' + play.entrance + ' and walked back to Pier')
    console.log(play.checks.join(' → '))
    for (const path of play.shots || []) console.log('Saved', path)
  }
  console.log('Visit in Door at', visit)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        json: { type: 'boolean' },
        play: { type: 'boolean' },
        software: { type: 'boolean' },
        assets: { type: 'string', multiple: true },
        shots: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    })
    if (values.help) {
      console.log(usage)
      console.log(
        'The default check only reads HTTP responses. Use --play only on a trusted localhost build. It runs game code in a fresh Chromium profile.',
      )
    } else {
      if (positionals.length !== 1) throw Error('Supply a game URL. Try ' + usage)
      const client = process.env.BROWSER_ORIGIN || 'http://localhost:' + (process.env.BROWSER_PORT || 8080)
      const report = await inspectGame(positionals[0], client, values)
      if (values.json) console.log(JSON.stringify(report))
      else show(report)
    }
  } catch (e) {
    const error = e.cause?.message || e.message
    const step = e.step || 'preflight'
    if (process.argv.includes('--json'))
      console.log(JSON.stringify({ ok: false, step, error, checks: e.checks || [] }))
    else console.error('Failed at ' + step + ' · ' + error)
    process.exitCode = 1
  }
}
