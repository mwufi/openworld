import test from 'node:test'
import assert from 'node:assert/strict'
import { PNG } from 'pngjs'
import { launch, visit, games, capture } from './web.mjs'

// Sample the final browser composite, including the cross-origin frames.
// A DOM or geometry assertion alone missed the original cut-off travel pass.
async function photo(page, name) {
  const png = await page.screenshot(capture ? { path: 'previews/' + name + '.png' } : {})
  const { data: pixels, width } = PNG.sync.read(png)
  return (x, y, w, h, matches) => {
    let count = 0
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) {
        const k = 4 * (j * width + i)
        if (matches(pixels[k], pixels[k + 1], pixels[k + 2])) count++
      }
    }
    return count / (w * h)
  }
}

test(
  'trees, pickups and held objects hide the correct parts of a live doorway',
  { timeout: 140000 },
  async (t) => {
    const browser = await launch(t)
    const page = await browser.newPage({ viewport: { width: 850, height: 545 }, reducedMotion: 'reduce' })
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('console', (m) => {
      if (/SCRIPT ERROR|SHADER ERROR|Error compiling shader/.test(m.text())) errors.push(m.text())
    })
    page.setDefaultTimeout(50000)
    const names = ['Sky Garden', 'Azure Coast', 'Neon Rally']
    await page.goto(visit(games[2]))
    await page.locator('#loading').waitFor({ state: 'hidden' })
    async function stand(game, x, z, yaw, pitch = 0) {
      // Restore real positions through the same path as the Back button.
      const pose = { x, y: 1.6, z, yaw, pitch, fov: 62 }
      await page.evaluate(
        ({ href, pose }) => {
          history.replaceState({ door: { index: 0, trail: [], pose } }, '', href)
          window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }))
        },
        { href: visit(games[game]), pose },
      )
      await page.waitForFunction(
        ([here, beyond]) =>
          document.querySelector('#title').textContent === here &&
          document.querySelector('#destination').textContent === beyond &&
          document.querySelector('#loading').hidden,
        [names[game], names[game === 1 ? 0 : 1]],
      )
      await page.evaluate(async () => {
        for (let frame = 0; frame < 6; frame++) await new Promise(requestAnimationFrame)
      })
    }
    async function inspect(game, selector) {
      await page.keyboard.press('v')
      const frame = page.frames().find((f) => f.url().startsWith(games[game] + 'play/'))
      await frame.locator(selector).waitFor()
    }
    await stand(2, 0, -20, Math.PI)
    let fraction = await photo(page, 'pit-distant')
    assert.ok(
      fraction(403, 228, 45, 38, (r, g, b) => g > 186 && b > 154) > 0.48,
      'a wall hides the distant arch',
    )
    assert.ok(
      fraction(413, 296, 16, 11, (r, g, b) => r > 238 && g > 200 && b < 180) > 0.26,
      'the door covered a gem',
    )
    for (const distance of [3, 2.93, 2.225]) {
      await stand(2, 0, -distance, Math.PI)
      fraction = await photo(page, 'pit-' + distance)
      assert.ok(
        fraction(365, 335, 120, 73, (r, g, b) => r > 222 && g > 183 && b < 211) > 0.62,
        'a terrace slab hides the paving at ' + distance + ' m',
      )
    }
    await inspect(2, '#board')
    fraction = await photo(page, 'scoreboard')
    assert.ok(
      fraction(324, 230, 190, 22, (r, g, b) => r < 80 && g < 70 && b < 122) > 0.8,
      'scoreboard is cut off',
    )
    await stand(0, -4.5, -10, Math.PI + 0.36, 0.14)
    fraction = await photo(page, 'canopy')
    assert.ok(
      fraction(360, 229, 84, 56, (r, g, b) => r > g + 45 && b > g + 32) > 0.93,
      'the door shows through the canopy',
    )
    assert.ok(
      fraction(358, 389, 69, 14, (r, g, b) => r > 220 && g > 160 && r > b + 38) > 0.48,
      'coast path missing below the tree',
    )
    await stand(0, 0, -3, Math.PI)
    await page.keyboard.press('v')
    await page.waitForFunction(() => document.querySelector('#stats').textContent.includes('pinballs'))
    fraction = await photo(page, 'pinball')
    assert.ok(
      fraction(218, 162, 108, 136, (r, g, b) => r < 90 && g < 80 && b < 135) > 0.55,
      'the view through the door covers the pinball table',
    )
    for (const z of [3, 0.34]) {
      await stand(1, 0, z, 0)
      await inspect(1, '#travelPass')
      fraction = await photo(page, 'pass-' + z)
      assert.ok(
        fraction(245, 289, 64, 71, (r, g, b) => r < 80 && g > 156 && b > 162) > 0.13,
        'the tint field is hidden',
      )
      assert.ok(
        fraction(326, 130, 210, 115, (r, g, b) => r > 220 && g > 160 && r > b + 16) > 0.15,
        'garden missing behind pass',
      )
    }
    await stand(1, 0, 4, 0, 0.08)
    await page.keyboard.press('e')
    await page.waitForFunction(() => document.querySelector('#stats').textContent.includes('ink lines'))
    fraction = await photo(page, 'drafting-gate')
    assert.ok(
      fraction(90, 166, 80, 165, (r, g, b) => b > r + 40 && b > g) > 0.65,
      'blueprint missing outside the arch',
    )
    assert.ok(
      fraction(325, 143, 193, 98, (r, g, b) => r > 220 && g > 160 && r > b + 16) > 0.12,
      'blueprint hid the garden',
    )
    assert.deepEqual(errors, [])
  },
)

test('the pit lane stays attached to the coast at racing speed', { timeout: 90000 }, async (t) => {
  const browser = await launch(t)
  const page = await browser.newPage({ viewport: { width: 850, height: 545 } })
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.goto(visit(games[2]))
  await page.locator('#title').getByText('Neon Rally').waitFor()
  await page.evaluate(() => {
    const pose = { x: 0, y: 1.6, z: -22, yaw: Math.PI, pitch: 0, fov: 62 }
    history.replaceState({ door: { index: 0, trail: [], pose } }, '', location.href)
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }))
  })
  await page.locator('#destination').getByText('Azure Coast').waitFor()
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 4500))
  // At 20 fps a car going 94 km/h advances 1.3 m between frames. A late
  // preview reveals a band of turquoise sea below the clipped terrace.
  await page.keyboard.down('w')
  let water = 0
  for (let i = 0; i < 32; i++) {
    await page.clock.fastForward(50)
    if (i >= 12) {
      const fraction = await photo(page, 'moving-pit-' + i)
      const sea = fraction(370, 285, 110, 190, (r, g, b) => r < 108 && g > 173 && b > 170 && g < 228)
      water = Math.max(water, sea)
      if (capture) console.log('moving-pit', i, sea.toFixed(3))
    }
    if ((await page.locator('#title').textContent()) === 'Azure Coast') break
  }
  await page.keyboard.up('w')
  assert.equal(await page.locator('#title').textContent(), 'Azure Coast')
  assert.ok(water < 0.02, 'sea visible in ' + Math.round(water * 100) + '% of the approach')
})
