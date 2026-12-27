// Run against a real running installation. Use the same viewport and browser
// when comparing builds. WebGL uses SwiftShader for repeatable headless runs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { launch, client, games } from './web.mjs'

test('measure the Rally doorway with all three games loaded', { timeout: 240000 }, async (t) => {
  const browser = await launch(t)
  const [width, height] = (process.env.VIEWPORT || '900x580').split('x').map(Number)
  const deviceScaleFactor = Number(process.env.DPR || 1)
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor })
  console.log(
    'Chromium',
    browser.version(),
    'SwiftShader',
    width + 'x' + height,
    'at',
    deviceScaleFactor + 'x',
  )
  page.setDefaultTimeout(70000)
  await page.addInitScript(() => {
    if (window !== window.top) {
      window.glCalls = 0
      // Count a canvas once per animation tick in which it actually draws.
      // A still view can reuse the previous image for many client ticks.
      window.paints = []
      let dirty = false,
        stamp = 0
      // Schedule this before the renderers schedule their own callbacks.
      // A reset requested inside draw() might run after the next draw.
      function begin(time) {
        stamp = performance.timeOrigin + time
        dirty = false
        requestAnimationFrame(begin)
      }
      requestAnimationFrame(begin)
      function paint() {
        if (dirty) return
        dirty = true
        window.paints.push(stamp)
      }
      for (const op of ['fillRect', 'drawImage']) {
        const proto = CanvasRenderingContext2D.prototype
        const draw = proto[op]
        proto[op] = function (...args) {
          if (!dirty && this.canvas.isConnected) paint()
          return draw.apply(this, args)
        }
      }
      for (const op of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
        const proto = WebGL2RenderingContext.prototype
        const draw = proto[op]
        proto[op] = function (...args) {
          window.glCalls++
          paint()
          return draw.apply(this, args)
        }
      }
      return
    }
    window.samples = []
    function sample(time) {
      window.samples.push(performance.timeOrigin + time)
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  const results = []
  async function measure(stage, operation) {
    await page.evaluate(() => (window.samples = []))
    await operation()
    const times = await page.evaluate(() => window.samples)
    assert.ok(times.length > 1, stage + ' did not produce enough samples')
    const durations = times
      .slice(1)
      .map((v, i) => v - times[i])
      .sort((a, b) => a - b)
    const ms = (times.at(-1) - times[0]) / durations.length
    const paints = await Promise.all(
      games.map(async (game) => {
        const frame = page.frames().find((f) => f.url().startsWith(game + 'play/'))
        if (!frame) return 0
        const count = await frame.evaluate(
          ([start, end]) => window.paints.filter((t) => t > start && t <= end).length,
          [times[0], times.at(-1)],
        )
        return +((count * 1000) / (times.at(-1) - times[0])).toFixed(1)
      }),
    )
    results.push({
      stage,
      frames: durations.length,
      'client fps': +(1000 / ms).toFixed(1),
      'garden paints/s': paints[0],
      'coast paints/s': paints[1],
      'rally paints/s': paints[2],
      'mean ms': +ms.toFixed(1),
      'p95 ms': +durations[Math.floor(durations.length * 0.95)].toFixed(1),
    })
    return paints
  }
  async function profile(stage) {
    await page.keyboard.press('p')
    await page.getByRole('heading', { name: /Your (profile|traveler)/i }).waitFor()
    await page.waitForTimeout(1200)
    const paints = await measure(stage, () => page.waitForTimeout(2300))
    if (!process.env.BASELINE) assert.deepEqual(paints, [0, 0, 0], 'idle games redrew behind the profile')
    await page.keyboard.press('Escape')
  }
  await page.goto(client)
  const ready = (name) =>
    page.waitForFunction((name) => document.querySelector('#destination').textContent === name, name)
  const walk = async (name) => {
    await page.keyboard.down('w')
    try {
      await page.waitForFunction((name) => document.querySelector('#title').textContent === name, name)
    } finally {
      await page.keyboard.up('w')
    }
  }
  await ready('Azure Coast')
  await profile('Profile in Garden')
  await walk('Azure Coast')
  await ready('Neon Rally')
  if (process.env.BLUEPRINT) await page.keyboard.press('e')
  await page.waitForTimeout(1000)
  await measure('At the door', () => page.waitForTimeout(3800))
  await profile('Profile by Rally')
  await measure('Walking through', () => walk('Neon Rally'))
  await measure('At the start line', () => page.waitForTimeout(3700))
  await profile('Profile in Rally')
  const parked = page.frames().filter((f) => games.slice(0, 2).some((g) => f.url().startsWith(g + 'play/')))
  assert.equal(parked.length, 2)
  for (const frame of parked) await frame.evaluate(() => (window.glCalls = 0))
  await page.keyboard.down('w')
  await measure('On the road', () => page.waitForTimeout(3800))
  await page.keyboard.up('w')
  console.table(results)
  const draws = await Promise.all(parked.map((f) => f.evaluate(() => window.glCalls)))
  console.log('Hidden WebGL draw calls while racing', draws)
  if (!process.env.BASELINE) assert.deepEqual(draws, [0, 0])
})
