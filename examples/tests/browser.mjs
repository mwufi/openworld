import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { hosts } from '../tools/hosts.mjs'

const root = new URL('../../', import.meta.url)
const binary =
  process.env.CHROMIUM_PATH ||
  ['/usr/bin/chromium', '/usr/bin/google-chrome', chromium.executablePath()].find(existsSync)
const local = process.env.OFFLINE
const compose = process.env.TEST_COMPOSE
test(
  (local ? 'Offline' : 'Two origins') + ' · see both renderers, cross the arch, fly and return',
  { timeout: 240000 },
  async (t) => {
    const browser = await chromium.launch({
      executablePath: binary,
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    })
    t.after(() => browser.close())
    const page = await browser.newPage({
      viewport: local || !process.env.PREVIEWS ? { width: 680, height: 410 } : { width: 900, height: 600 },
    })
    const errors = [],
      requests = []
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.log(e.message)
    })
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
      console.log(msg.type(), msg.text().slice(0, 300))
    })
    page.on('request', (req) => {
      if (/^https?:/.test(req.url())) requests.push(req.url())
    })
    const capture = async (name) => {
      console.log(name)
      if (process.env.PREVIEWS)
        await page.screenshot({ path: fileURLToPath(new URL('previews/' + name + '.png', root)) })
    }
    const wait = async (fn) => page.waitForFunction(fn, null, { timeout: 70000 })
    const press = (k) => page.keyboard.press(k)
    const holdUntil = async (key, fn) => {
      await page.keyboard.down(key)
      try {
        await wait(fn)
      } finally {
        await page.keyboard.up(key)
      }
    }
    let app
    if (local) {
      await page.context().setOffline(true)
      // Open the downloaded document as a player would. Sending the whole
      // export over the browser automation channel can close the test page.
      await page.goto(new URL('dist/Doorway.html', root).href, { timeout: 70000 })
    } else if (compose) {
      app = { home: 'http://localhost:8080/', dest: 'http://localhost:8081/' }
      // A fresh Compose deployment should open the arch with no URL entry.
      await page.goto(app.home)
    } else {
      app = await hosts()
      t.after(() => app.close())
      console.log(app.start)
      await page.goto(app.home)
      await page.locator('#address').fill(app.dest)
      await page.locator('#settings button').click()
      assert.equal(new URL(page.url()).searchParams.get('door'), app.dest)
    }
    await wait(() => window.doorway?.diagnostics.status === 'live')
    await capture('coast')
    assert.equal(await page.locator('canvas').count(), 1)
    assert.equal(await page.locator('iframe').count(), 1)
    assert.equal(await page.locator('video').count(), 0)
    assert.match(await page.locator('#sky').evaluate((el) => el.style.clipPath), /^polygon/)
    const diagnostics = () => page.evaluate(() => window.doorway.diagnostics)
    console.log(await diagnostics())
    assert.match((await diagnostics()).remote, /^Godot 4\./)
    if (!local) {
      assert.notEqual(new URL(app.home).origin, new URL(app.dest).origin)
      assert.ok(requests.includes(app.dest + 'world.wasm'))
      assert.ok(requests.includes(app.dest + 'world.pck'))
      assert.equal(await page.evaluate(() => typeof window.Engine), 'undefined')
      assert.equal(await page.evaluate(() => document.querySelector('iframe').contentDocument), null)
      await press('l')
      await capture('connection')
      await press('Escape')
    }
    await press('e')
    await wait(() => window.doorway.diagnostics.coast.lines > 500)
    await press('v')
    await page.locator('#signature').fill('Wanderer')
    await press('Enter')
    await capture('blueprint')
    assert.equal(await page.locator('#signature').inputValue(), 'Wanderer')
    await press('v')
    await holdUntil('w', () => window.doorway.pose.inside)
    await holdUntil('w', () => window.doorway.pose.hasStar)
    await press('v')
    await press('e')
    await wait(
      () =>
        window.doorway.diagnostics.stats.includes('28 RigidBody3D') &&
        window.doorway.diagnostics.stats.includes('12 2D'),
    )
    await capture('garden')
    await wait(() => /[1-9]\d* contacts/.test(window.doorway.diagnostics.stats))
    await press('v')
    await holdUntil('Space', () => window.doorway.pose.y >= 2.45)
    await press('t')
    await wait(() => document.querySelector('#coast').style.visibility === 'visible')
    await capture('return')
    await holdUntil('w', () => !window.doorway.pose.inside)
    await page.keyboard.down('Space')
    await page.waitForTimeout(650)
    await page.keyboard.up('Space')
    assert.ok(Math.abs((await page.evaluate(() => window.doorway.pose.y)) - 1.6) < 1e-5)
    assert.equal(await page.locator('#count').innerText(), '1 / 1')
    assert.equal((await diagnostics()).blueprint, true)
    await press('r')
    await wait(() => !window.doorway.pose.hasStar && !window.doorway.diagnostics.blueprint)
    if (local) assert.deepEqual(requests, [])
    else {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.waitForTimeout(1250)
      await capture('phone')
      await page.goto(app.dest)
      await wait(() => document.querySelector('#version')?.textContent.includes('Godot 4'))
      await press('e')
      await wait(() => document.querySelector('#physics').textContent.includes('28 RigidBody3D'))
      await capture('solo')
    }
    assert.deepEqual(errors, [])
  },
)
