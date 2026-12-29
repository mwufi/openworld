import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { once } from 'node:events'
import { pathToFileURL } from 'node:url'
import { strFromU8, unzipSync } from 'fflate'
import { starterFiles } from '../tools/create-world.mjs'
import { checkWorld } from '../tools/check-world.mjs'
import { parseManifest } from '../browser/manifest.js'
import { launch, client, games } from './web.mjs'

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
  assert.equal(await page.locator('#play-local').getAttribute('href'), client)
  assert.equal(await page.locator('#play-local').isVisible(), true)
  const config = await (await page.request.get(client + 'client.json')).json()
  if (config.workshop) {
    assert.equal(await page.locator('[data-service="editor"]').getAttribute('href'), config.workshop)
    assert.equal(
      await page.locator('[data-service="market"]').getAttribute('href'),
      config.worlds.find((w) => w.name === 'Night Market').href,
    )
  }
  await page.getByRole('button', { name: 'Layout', exact: true }).click()
  assert.equal(await page.locator('#plan').isVisible(), true)
  await page.getByRole('button', { name: 'In the game' }).click()
  assert.equal(await page.locator('#street').isVisible(), true)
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
  await page.locator('#devices summary').click()
  await page.getByRole('checkbox', { name: 'WebGL 2' }).check()
  await page.getByRole('checkbox', { name: 'GPU only' }).check()
  assert.deepEqual((await manifest()).requires, ['webgl2', 'gpu'])
  await page
    .locator('#poster')
    .setInputFiles({ name: 'title.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  assert.equal(await page.locator('#starter').isDisabled(), true)
  assert.equal(await page.locator('#download').isVisible(), false)
  await page.locator('#poster').setInputFiles('docs/assets/market.jpg')
  await page
    .locator('#video')
    .setInputFiles({ name: 'big.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(8 * 1024 * 1024 + 1) })
  assert.match(await page.locator('#problem').textContent(), /8 MiB/)
  await page.locator('#clear-files').click()
  assert.equal((await manifest()).media, undefined)
  await page.setViewportSize({ width: 320, height: 650 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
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
  for (const url of ['index.html', 'start/index.html', 'roadmap/index.html', 'platform/index.html']) {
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

test('the platform study shows the route, links to evidence and exports filtered requirements', async (t) => {
  const browser = await launch(t)
  const page = await browser.newPage({ viewport: { width: 1000, height: 720 } })
  page.setDefaultTimeout(6000)
  const guide = client + 'docs/platform/'
  await page.goto(guide)
  const rows = page.locator('#rows details')
  assert.equal(await rows.count(), 54)
  assert.equal(await page.locator('#chart > div').count(), 41)
  await page.locator('[data-scene="blocked"]').click()
  assert.match(await page.locator('#route').textContent(), /walkable path/)
  await page.locator('[data-scene="empty"]').click()
  assert.match(await page.locator('#route').textContent(), /Path open.*0 objects/)
  await page.locator('#phase').selectOption('First')
  assert.equal(await rows.count(), 12)
  await page.getByRole('button', { name: /^Districts/ }).click()
  const count = await rows.count()
  assert.ok(count > 0 && count < 12)
  await page.reload()
  assert.equal(await rows.count(), count)
  const pending = page.waitForEvent('download')
  await page.locator('#download').click()
  const file = await pending
  const data = JSON.parse(await readFile(await file.path(), 'utf8'))
  assert.equal(data.requirements.length, count)
  assert.ok(data.requirements.every((r) => r.phase === 'First' && r.area === 'Districts'))
  await page.locator('#reset').click()
  assert.equal(await rows.count(), 54)
  await page.goto(guide + '#item-layout')
  await page.locator('#item-layout[open]').waitFor()
  assert.match(
    await page.locator('#item-layout .references a').first().getAttribute('href'),
    new RegExp('Roblox/creator-docs/blob/' + data.snapshot.roblox + '/.+#L[0-9]+-L[0-9]+$'),
  )
})

test(
  'the downloaded starter works on its own and lets a player walk into Rally and back',
  { timeout: 80000 },
  async (t) => {
    const browser = await launch(t)
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } })
    page.setDefaultTimeout(25000)
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    await page.goto(client + 'docs/start/')
    const packed = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Download the SDK' }).click()
    const sdk = await packed
    assert.equal(sdk.suggestedFilename(), 'door.tgz')
    assert.equal((await readFile(await sdk.path())).readUInt16BE(0), 0x1f8b)
    await page.locator('#game-name').fill('My pier')
    assert.equal(await page.locator('#target').inputValue(), games[2] + '#start')
    await page.locator('#target').fill('https://wrong.example/#123')
    assert.equal(await page.locator('#starter').isDisabled(), true)
    await page.locator('#target').fill(games[2] + '#start')
    await page.locator('#devices summary').click()
    await page.getByRole('checkbox', { name: 'WebGL 2' }).check()
    await page.locator('#poster').setInputFiles('docs/assets/azure.webp')
    await page.locator('#video').setInputFiles('examples/coast/site/tour.mp4')
    const pending = page.waitForEvent('download')
    await page.locator('#starter').click()
    const zip = await pending
    assert.equal(zip.suggestedFilename(), 'Door-starter.zip')
    const files = unzipSync(await readFile(await zip.path()))
    const expected = starterFiles(new URL(client).origin)
    expected['.well-known/door.json'] = (await page.locator('#manifest-code').textContent()) + '\n'
    expected['preview/cover.webp'] = await readFile('docs/assets/azure.webp')
    expected['preview/tour.mp4'] = await readFile('examples/coast/site/tour.mp4')
    assert.deepEqual(Object.keys(files).sort(), Object.keys(expected).sort())
    const dir = await mkdtemp(join(tmpdir(), 'guide-game-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    for (const [name, source] of Object.entries(expected)) {
      if (typeof source === 'string') assert.equal(strFromU8(files[name]), source)
      else assert.ok(source.equals(files[name]))
      const path = join(dir, name)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, files[name])
    }
    const { server } = await import(pathToFileURL(join(dir, 'serve.mjs')))
    const site = server().listen(0, '127.0.0.1')
    t.after(() => site.close())
    await once(site, 'listening')
    const url = 'http://localhost:' + site.address().port + '/'
    const { visit, info } = await checkWorld(url, client)
    assert.deepEqual(info.requires, ['webgl2'])
    assert.deepEqual(info.media, { poster: url + 'preview/cover.webp', video: url + 'preview/tour.mp4' })
    const open = page.getByRole('link', { name: 'Open in Door' })
    await page.goto(url + '?launch=private#unlisted')
    await page.getByRole('heading', { name: 'My pier' }).waitFor()
    assert.equal(await open.getAttribute('href'), visit)
    const { visit: atExit } = await checkWorld(url + '#exit', client)
    await page.goto(url + '?launch=private#exit')
    await page.waitForFunction((href) => document.getElementById('visit').href === href, atExit)
    const canvas = page.locator('canvas')
    const fromExit = await canvas.screenshot()
    const { visit: atPier } = await checkWorld(url + '#pier', client)
    await page.goto(url + '#pier')
    await page.getByRole('heading', { name: 'My pier' }).waitFor()
    assert.equal(await open.getAttribute('href'), atPier)
    assert.ok(!fromExit.equals(await canvas.screenshot()), 'The two entrances should give different views.')
    await open.click()
    await page.waitForURL(atPier)
    const waitFor = (id, value) =>
      page.waitForFunction(([id, value]) => document.getElementById(id).textContent === value, [id, value])
    await waitFor('title', 'My pier')
    for (const world of ['Neon Rally', 'My pier']) {
      if (world === 'My pier') await page.keyboard.press('t')
      await waitFor('destination', world)
      await page.keyboard.down('w')
      try {
        await waitFor('title', world)
      } finally {
        await page.keyboard.up('w')
      }
    }
    assert.deepEqual(errors, [])
  },
)
