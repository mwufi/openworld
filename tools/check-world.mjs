// Standalone HTTP checks for the common reasons a live door won't open.
// Import the real client parser, but never execute a game's scripts here.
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
    await response.body?.cancel()
    const cors = response.headers.get('access-control-allow-origin')
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    const video = kind === 'video'
    const allowed = video
      ? ['video/mp4', 'video/webm']
      : ['image/png', 'image/jpeg', 'image/webp', 'image/avif']
    if (!response.ok || (cors !== '*' && cors !== viewer) || !allowed.includes(type))
      throw Error('Check the ' + kind + ' URL, anonymous CORS and MIME type.')
    if (Number(response.headers.get('content-length')) > (video ? 8 : 2) * 1024 * 1024)
      throw Error('The ' + kind + ' is too large for a preview.')
  }
  return { info, visit: doorURL(here.href, viewer) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!process.argv[2]) throw Error('Supply a game URL. Try npm run check:world -- http://localhost:8083/')
    const client = process.env.BROWSER_ORIGIN || 'http://localhost:' + (process.env.BROWSER_PORT || 8080)
    const { info, visit } = await checkWorld(process.argv[2], client)
    console.log(info.name + ' · manifest and runtime headers checked')
    console.log('Runtime', info.runtime)
    if (info.requires.length) console.log('Requires', info.requires.join(', '))
    if (info.media) console.log('Checked preview', Object.keys(info.media).join(' and '))
    for (const d of info.doors)
      console.log('  #' + d.id, d.href ? (d.mode || 'live') + ' → ' + d.href : 'arrival only')
    console.log('Try the live handshake in Door at', visit)
  } catch (e) {
    console.error(e.cause?.message || e.message)
    process.exitCode = 1
  }
}
