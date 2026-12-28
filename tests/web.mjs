import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'

export const origin = (port) => 'http://localhost:' + port + '/'
export const client = origin(process.env.BROWSER_PORT || 8080)
export const api = origin(process.env.API_PORT || 8084)
export const games = [
  origin(process.env.GARDEN_PORT || 8081),
  origin(process.env.COAST_PORT || 8082),
  origin(process.env.RALLY_PORT || 8083),
]
export const visit = (url) => client + '#visit=' + encodeURIComponent(url)
export const capture = process.env.PREVIEWS
export async function launch(t, { webgl = true } = {}) {
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      ['/usr/bin/chromium', '/usr/bin/google-chrome', chromium.executablePath()].find(existsSync),
    args: webgl ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : ['--disable-webgl'],
  })
  t.after(() => browser.close())
  return browser
}

// A recipient opens the file in a different browser with no shared WebGL
// process, storage, network or session from the project owner.
export async function offlineFile(t, errors, requests, width, height, name, html) {
  const browser = await launch(t)
  const page = await browser.newPage({ viewport: { width, height }, offline: true })
  page.setDefaultTimeout(22000)
  page.on('pageerror', (e) => errors.push(e.message))
  // Give the file a real document location. Creating a sandboxed child
  // inside a never-navigated about:blank can abort Chrome's site check.
  let url
  if (process.env.DOOR_TEST_FILES === '1') {
    const dir = await mkdtemp(join(tmpdir(), 'door-offline-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    const file = join(dir, name)
    await writeFile(file, html)
    url = pathToFileURL(file).href
  } else {
    // Some managed browsers disallow file URLs. Fulfill only the initial
    // navigation in memory and keep the network offline for the whole test.
    url = 'https://offline.example/' + name
    await page.route(url, (route) => route.fulfill({ contentType: 'text/html', body: html }), {
      times: 1,
    })
  }
  page.on('request', (r) => {
    if (!r.isNavigationRequest() || r.url() !== url) requests.push(r.url())
  })
  await page.goto(url)
  return page
}
