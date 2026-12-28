import test from 'node:test'
import assert from 'node:assert/strict'
import { launch, client, games, visit } from './web.mjs'
test('with WebGL disabled, a visitor can play Rally, inspect a closed door and return without launching either 3D engine', async (t) => {
  const browser = await launch(t, { webgl: false })
  const page = await browser.newPage({ viewport: { width: 720, height: 590 } })
  page.setDefaultTimeout(18000)
  const forbidden = [],
    videos = [],
    errors = []
  page.on('request', (r) => {
    if (games.slice(0, 2).some((url) => r.url().startsWith(url + 'play/'))) forbidden.push(r.url())
    if (r.url().endsWith('.mp4')) videos.push(r.url())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(client)
  await page.locator('.media-preview img').waitFor()
  assert.match(await page.locator('#content').innerText(), /WebGL 2/)
  assert.equal(await page.locator('iframe').count(), 0)
  const playClip = async (game) => {
    await page.getByRole('button', { name: 'Watch preview' }).click()
    await page.waitForFunction(() => document.querySelector('.media-preview video')?.currentTime > 0)
    assert.deepEqual(videos, [game + 'preview/tour.mp4'])
    videos.length = 0
  }
  assert.deepEqual(videos, [])
  await playClip(games[0])
  await page.getByRole('button', { name: 'Play Neon Rally' }).click()
  await page.locator('#title').filter({ hasText: 'Neon Rally' }).waitFor()
  await page.keyboard.press('t')
  const exit = page.locator('#destination').filter({ hasText: 'Azure Coast · Preview' })
  await exit.waitFor()
  await page.keyboard.down('w')
  try {
    await page.locator('.media-preview img[alt*="Azure Coast"]').waitFor()
  } finally {
    await page.keyboard.up('w')
  }
  assert.deepEqual(videos, [])
  await playClip(games[1])
  await page.getByRole('button', { name: 'Stay in Neon Rally' }).click()
  assert.equal(await page.locator('#title').textContent(), 'Neon Rally')
  assert.equal(page.url(), visit(games[2]))
  assert.equal(await page.locator('iframe').count(), 1)
  await exit.click()
  await page.getByRole('button', { name: 'Stay in Neon Rally' }).click()
  assert.deepEqual(errors, [])
  assert.deepEqual(forbidden, [])
})
