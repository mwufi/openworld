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
