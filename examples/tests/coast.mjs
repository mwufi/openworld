import test from 'node:test'
import assert from 'node:assert/strict'
import { launch, visit, games, capture } from '../../tests/web.mjs'

test('a guest can light the beacon, ride both ways and return later', { timeout: 160000 }, async (t) => {
  const browser = await launch(t)
  const page = await browser.newPage({ viewport: { width: 900, height: 580 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (/SHADER ERROR|Error compiling shader/.test(m.text())) errors.push(m.text())
  })
  // Observe the poses the game already sends. All movement and actions
  // below come from the regular player controls.
  await page.addInitScript(() => {
    const post = MessagePort.prototype.postMessage
    MessagePort.prototype.postMessage = function (message, ...rest) {
      if (message?.type === 'frame' && message.active) window.eye = message.pose
      return post.call(this, message, ...rest)
    }
  })
  page.setDefaultTimeout(32000)
  const frame = () => page.frames().find((f) => f.url().startsWith(games[1] + 'play/'))
  const action = (text) =>
    page.waitForFunction((expected) => document.querySelector('#action span').textContent === expected, text)
  const shot = async (name) => {
    if (capture) await page.screenshot({ path: 'previews/trip-' + name + '.png' })
  }
  const walk = async (key, axis, limit, sign) => {
    await page.keyboard.down(key)
    try {
      await frame().waitForFunction(
        ([axis, limit, sign]) => (window.eye?.[axis] - limit) * sign > 0,
        [axis, limit, sign],
      )
    } finally {
      await page.keyboard.up(key)
    }
  }
  const ready = async () => {
    await page.locator('#title').getByText('Azure Coast').waitFor()
    await page.locator('#loading').waitFor({ state: 'hidden' })
    await frame().waitForFunction(() => window.eye)
  }
  await page.goto(visit(games[1]))
  await ready()
  await walk('w', 'x', 33.65, 1)
  await shot('pier')
  assert.ok(Math.abs((await frame().evaluate(() => window.eye.y)) + 0.8) < 0.01)
  await walk('s', 'x', 14.53, -1)
  await walk('a', 'z', -6.65, -1)
  await frame().getByText('Both prisms found').waitFor()
  await shot('both')
  await walk('d', 'z', 28.55, 1)
  await walk('s', 'x', 5.6, -1)
  await action('Light beacon')
  await page.keyboard.press('e')
  await action('Riding lift')
  await shot('lift')
  await action('Ride down')
  assert.ok(Math.abs((await frame().evaluate(() => window.eye.y)) - 9.76) < 0.01)
  await page.keyboard.press('t')
  await shot('lookout')
  await page.keyboard.press('b')
  await page.getByRole('dialog').getByText('Lighthouse prism', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await page.keyboard.press('e')
  await action('Ride up')
  assert.ok(Math.abs((await frame().evaluate(() => window.eye.y)) - 2.95) < 0.01)
  await page.reload()
  await ready()
  // Reload can restore the lift and the direction the player last faced.
  // Restart from the promenade to verify the saved beacon from a fresh visit.
  await page.keyboard.press('r')
  await frame().waitForFunction(() => window.eye.x < 0)
  await walk('w', 'x', 8, 1)
  await frame().getByText('Beacon lit', { exact: true }).waitFor()
  assert.equal(await page.locator('#count').textContent(), '1')
  assert.deepEqual(errors, [])
})
