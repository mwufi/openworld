import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { parseManifest } from '../browser/manifest.js'
import { launch, client } from './web.mjs'

test('the developer site generates a valid manifest and stays usable on a phone', async (t) => {
  const browser = await launch(t)
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(response.url())
  })
  const guide = client + 'docs/'
  const example = 'http://localhost:8086/'
  await page.goto(guide)
  const landing = JSON.parse(await page.locator('#example-welcome').textContent())
  assert.equal(parseManifest(landing, example).entrance, 'pier')
  await page.getByRole('button', { name: 'Next view' }).click()
  await page.getByText('Azure Coast', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Previous view' }).click()
  await page.getByRole('button', { name: 'Watch demo' }).click()
  await page.waitForFunction(() => document.querySelector('video').currentTime > 0)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelector('video').paused)
  await page.getByRole('button', { name: 'Receive travelers' }).click()
  assert.equal(await page.locator('#welcome').isVisible(), true)
  await page.getByRole('link', { name: 'Build a door' }).click()
  const code = page.locator('#manifest-code')
  const manifest = async () => parseManifest(JSON.parse(await code.textContent()), example)
  assert.equal((await manifest()).doors[1].id, 'exit')
  await page.locator('#game-name').fill('The "Marina" <north>')
  for (const url of ['https://u:p@example.org/', 'http://example.org/', 'https://games.example/#123']) {
    await page.locator('#target').fill(url)
    assert.equal(await page.locator('#download').isVisible(), false)
    assert.equal(await page.locator('[data-copy="manifest-code"]').isDisabled(), true)
  }
  await page.locator('#target').fill('https://games.example/island/#dock')
  const value = await manifest()
  assert.equal(value.doors[1].href, 'https://games.example/island/#dock')
  assert.equal(value.name, 'The "Marina" <north>')
  const pending = page.waitForEvent('download')
  await page.locator('#download').click()
  const file = await pending
  assert.equal(file.suggestedFilename(), 'door.json')
  assert.deepEqual(
    JSON.parse(await readFile(await file.path(), 'utf8')),
    JSON.parse(await code.textContent()),
  )
  await page.getByRole('link', { name: 'For agents', exact: true }).click()
  assert.equal(new URL(page.url()).hash, '#agents')
  const text = await page.request.get(guide + 'llms.txt')
  assert.match(await text.text(), /Doorway v2/)
  await page.setViewportSize({ width: 320, height: 650 })
  for (const url of ['index.html', 'start/index.html', 'roadmap/index.html']) {
    await page.goto(guide + url)
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320, url)
    const deadAnchors = await page
      .locator('a[href^="#"]')
      .evaluateAll((links) =>
        links.filter((link) => !document.getElementById(link.hash.slice(1))).map((link) => link.hash),
      )
    assert.deepEqual(deadAnchors, [])
  }
  assert.deepEqual(errors, [])
})
