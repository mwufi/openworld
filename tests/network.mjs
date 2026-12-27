import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'
const origin = (port) => 'http://localhost:' + port + '/'
const client = origin(process.env.BROWSER_PORT || 8080)
const games = [
  origin(process.env.GARDEN_PORT || 8081),
  origin(process.env.COAST_PORT || 8082),
  origin(process.env.RALLY_PORT || 8083),
]
const capture = process.env.PREVIEWS
test('one continuous walk through three games on three separate origins', { timeout: 250000 }, async (t) => {
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      ['/usr/bin/chromium', '/usr/bin/google-chrome', chromium.executablePath()].find(existsSync),
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  })
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: capture ? { width: 1000, height: 640 } : { width: 760, height: 460 },
  })
  const errors = [],
    requests = []
  page.setDefaultTimeout(70000)
  page.on('console', (m) => {
    if (m.type() === 'error' || process.env.VERBOSE) console.log(m.type(), m.text().slice(0, 260))
  })
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log('page error', e.message)
  })
  page.on('request', (req) => requests.push(req.url()))
  const shot = async (name) => {
    console.log(
      name,
      await page.locator('#title').innerText(),
      await page.locator('#destination').innerText(),
      page.url(),
    )
    if (capture) await page.screenshot({ path: 'previews/' + name + '.png' })
  }
  const waitTitle = (title) =>
    page.waitForFunction((title) => document.querySelector('#title').textContent === title, title)
  const see = (title) =>
    page.waitForFunction((title) => document.querySelector('#destination').textContent === title, title)
  const key = page.keyboard
  await page.goto(client)
  try {
    await waitTitle('Sky Garden')
    await see('Azure Coast')
    await page.waitForTimeout(850)
    await shot('sky')
    await key.down('w')
    await waitTitle('Azure Coast')
    await key.up('w')
    await page.waitForTimeout(850)
    await shot('azure')
    assert.equal(await page.locator('#count').innerText(), '1')
    await key.press('e')
    await see('Neon Rally')
    await page.waitForFunction(() => document.querySelector('#stats').textContent.includes('ink'))
    await shot('neon-gate')
    await key.down('w')
    await waitTitle('Neon Rally')
    await key.up('w')
    await page.waitForTimeout(1000)
    await shot('race')
    await key.press('t')
    await see('Azure Coast')
    await shot('pit')
    await key.down('w')
    await waitTitle('Azure Coast')
    await waitTitle('Sky Garden')
    await key.up('w')
    await shot('homecoming')
    assert.equal(await page.locator('#count').innerText(), '2')
    assert.ok(
      await page.evaluate(() =>
        [...document.querySelectorAll('iframe')].every((f) => f.contentDocument === null),
      ),
    )
    for (const game of games) assert.ok(requests.includes(game + '.well-known/door.json'))
    assert.equal(await page.locator('video').count(), 0)
    assert.ok(
      !requests.some((u) => u.startsWith(origin(process.env.API_PORT || 8084))),
      'guest travel never calls the provider',
    )
    assert.deepEqual(errors, [])
  } catch (err) {
    await shot('failed')
    console.log(await page.locator('body').innerText())
    throw err
  }
})
