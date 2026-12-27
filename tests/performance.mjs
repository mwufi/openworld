// Run against a real running installation. Use the same viewport and browser
// when comparing builds. WebGL uses SwiftShader for repeatable headless runs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { launch, client, games } from './web.mjs'

test('measure the Rally doorway with all three games loaded', { timeout: 240000 }, async (t) => {
  const browser = await launch(t)
  const page = await browser.newPage({ viewport: { width: 900, height: 580 } })
  page.setDefaultTimeout(70000)
  await page.addInitScript(() => {
    if (window !== window.top) {
      window.glCalls = 0
      for (const op of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
        const proto = WebGL2RenderingContext.prototype
        const draw = proto[op]
        proto[op] = function (...args) {
          window.glCalls++
          return draw.apply(this, args)
        }
      }
      return
    }
    window.samples = []
    function sample(time) {
      window.samples.push(time)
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
    results.push({
      stage,
      frames: durations.length,
      fps: +(1000 / ms).toFixed(1),
      'mean ms': +ms.toFixed(1),
      'p95 ms': +durations[Math.floor(durations.length * 0.95)].toFixed(1),
    })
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
  await walk('Azure Coast')
  await ready('Neon Rally')
  if (process.env.BLUEPRINT) await page.keyboard.press('e')
  await page.waitForTimeout(1000)
  await measure('At the door', () => page.waitForTimeout(3800))
  await measure('Walking through', () => walk('Neon Rally'))
  await measure('At the start line', () => page.waitForTimeout(3700))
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
