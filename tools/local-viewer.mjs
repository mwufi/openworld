// Local test and recording tools for a trusted build. This process never
// runs in the shared Workshop server or borrows a browser profile.
import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { address } from '../browser/manifest.js'

const modules = new Set([
  '/browser/peer.js',
  '/browser/navigation.js',
  '/browser/player.js',
  '/browser/projection.js',
  '/browser/device.js',
  '/browser/manifest.js',
  '/sdk/geometry.js',
  '/sdk/links.js',
])
const controller =
  '<!doctype html><style>body{margin:0;background:#111}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style><body></body>'

export function local(value) {
  const url = address(value)
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.search)
    throw Error('Serve a trusted build on localhost without a query string.')
  return url
}

export async function withLocalViewer(info, { software, assets, client, partner }, run) {
  const allowed = new Set([local(info.origin).origin])
  for (const value of assets || []) {
    const url = local(value)
    if (url.href !== url.origin + '/') throw Error('Use a local origin for --assets.')
    allowed.add(url.origin)
  }
  if (software && info.requires.includes('gpu'))
    throw Error('This game needs hardware graphics acceleration. Omit --software on a GPU worker.')
  const executablePath =
    process.env.CHROMIUM_PATH ||
    [
      '/usr/bin/chromium',
      '/usr/bin/google-chrome',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      chromium.executablePath(),
    ].find(existsSync)
  if (!executablePath) throw Error('Install Chrome or Chromium and set CHROMIUM_PATH to its executable.')
  const browser = await chromium.launch({
    executablePath,
    args: software ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : [],
  })
  const timer = setTimeout(() => browser.close().catch(() => {}), 180000)
  try {
    const context = await browser.newContext({
      acceptDownloads: false,
      serviceWorkers: 'block',
      permissions: [],
      viewport: { width: 960, height: 600 },
      deviceScaleFactor: 1.4,
    })
    // An intercepted viewer on a different origin exercises the normal referrer
    // and MessagePort checks. Only trusted, local, read-only inputs are needed.
    const viewer = client
      ? local(client).origin
      : ['http://127.0.0.1:9997', 'http://127.0.0.1:9998'].find((url) => !allowed.has(url))
    if (allowed.has(viewer)) throw Error('Give the viewer, game and assets separate origins.')
    const other =
      partner &&
      Array.from({ length: 20 }, (_, i) => 'http://localhost:' + (9970 + i)).find(
        (url) => url !== viewer && !allowed.has(url),
      )
    if (partner && !other) throw Error('Leave one loopback origin free for the test game.')
    if (!viewer) throw Error('Leave a loopback origin free on port 9997 or 9998.')
    let blocked
    const stopped = Promise.withResolvers()
    await context.routeWebSocket('**/*', (socket) => socket.close())
    await context.route('**/*', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin === viewer) {
        if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: controller })
        if (modules.has(url.pathname))
          return route.fulfill({
            contentType: 'text/javascript',
            body: await readFile(new URL('..' + url.pathname, import.meta.url)),
          })
      } else if (url.origin === other && request.method() === 'GET') {
        const name = url.pathname.slice(1) + (url.pathname.endsWith('/') ? 'index.html' : '')
        if (Object.hasOwn(partner, name)) {
          const type = name.endsWith('.js')
            ? 'text/javascript'
            : name.endsWith('.json')
              ? 'application/json'
              : 'text/html'
          return route.fulfill({
            contentType: type,
            body: partner[name],
            headers: { 'Access-Control-Allow-Origin': '*' },
          })
        }
      } else if (allowed.has(url.origin) && ['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
        try {
          const response = await route.fetch({ maxRedirects: 0, timeout: 30000 })
          if (response.status() < 300 || response.status() >= 400) return route.fulfill({ response })
        } catch {
          return route.abort('failed')
        }
      }
      blocked =
        'Blocked ' +
        request.method() +
        ' ' +
        url.origin +
        url.pathname +
        '. The check allows only reads from the game, without redirects. Serve that file with the game, or use --assets for a second local origin.'
      stopped.resolve()
      return route.abort('blockedbyclient')
    })
    const page = await context.newPage()
    try {
      await page.goto(viewer + '/')
      const result = await Promise.race([run(page, other), stopped.promise])
      if (blocked) throw Error(blocked)
      return result
    } catch (error) {
      throw blocked ? Error(blocked) : error
    }
  } finally {
    clearTimeout(timer)
    await browser.close()
  }
}
