import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { checkPlot } from '../../sdk/plot.js'
import { launch, origin } from '../../tests/web.mjs'

const workshop = origin(process.env.WORKSHOP_PORT || 8087)

test('a creator can plan a blank district locally and publish the same kit after confirmation', async (t) => {
  const browser = await launch(t, { webgl: false })
  const page = await browser.newPage({ viewport: { width: 320, height: 667 } })
  page.setDefaultTimeout(8000)
  const errors = []
  const writes = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (req) => {
    if (req.method() === 'POST') writes.push(req.url())
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const field = (label) => page.getByLabel(label, { exact: true })
  const download = async () => {
    const file = page.waitForEvent('download')
    await click('Save JSON')
    return JSON.parse(await readFile(await (await file).path(), 'utf8'))
  }
  await page.goto(workshop)
  await click('My projects')
  await click('New district')
  assert.ok(await page.locator('dialog').evaluate((d) => d.scrollWidth === d.clientWidth))
  const original = await download()
  assert.equal(original.kit.meters, 2)
  assert.deepEqual(original.kit.textures, ['sign'])
  assert.deepEqual(original.kit.entry, [3, 5])
  assert.deepEqual(original.kit.exit, [3, 0])
  assert.deepEqual(original.layout.items, [])
  assert.equal(checkPlot(original.kit, original.layout).ok, true)

  await click('Add piece')
  const id = field('Piece 4 ID')
  for (const value of ['https://example.com', 'tower']) {
    await id.fill(value)
    await click('Continue')
    assert.ok(await id.evaluate((input) => !input.validity.valid))
  }
  await id.fill('sky-tram')
  await field('Piece 4 width').fill('64')
  await click('Continue')
  assert.ok(await field('Piece 4 width').evaluate((input) => !input.validity.valid))
  await field('Piece 4 width').fill('3')
  await field('Piece 4 cost').fill('26')
  await click('Continue')
  assert.ok(await field('Piece 4 cost').evaluate((input) => !input.validity.valid))
  await field('Budget (pt)').fill('40')
  await click('Remove kiosk')
  await field('District name').fill('Tram Station')
  await field('Columns').fill('8')
  await field('Rows').fill('5')
  await field('Tile size (m)').fill('1.5')
  await field('Include a district sign').uncheck()
  const plan = await download()
  assert.deepEqual(plan.kit.entry, [4, 4])
  assert.deepEqual(plan.kit.exit, [4, 0])
  assert.deepEqual(plan.kit.textures, [])
  assert.equal(plan.kit.meters, 1.5)
  assert.deepEqual(plan.kit.pieces[2], { id: 'sky-tram', width: 3, depth: 1, cost: 26 })
  assert.equal(checkPlot(plan.kit, plan.layout).ok, true)
  await click('Continue')
  assert.equal(await field('Project name').inputValue(), 'Tram Station')
  await click('Back to setup')
  assert.deepEqual(await download(), plan)
  await click('Continue')
  assert.deepEqual(writes, [])

  await click('Create project')
  await page.locator('#badge.owner').waitFor()
  const project = new URL(page.url()).pathname.split('/').at(-1)
  const ownerKey = await page.evaluate(
    (id) => JSON.parse(localStorage['door.workshop.owners.1'])[id].ownerKey,
    project,
  )
  const url = workshop + 'v1/projects/' + project
  try {
    await page.locator('[data-piece="sky-tram"]').waitFor()
    const { name, kit, layout, assets } = await (await page.request.get(url + '/source')).json()
    assert.deepEqual({ name, kit, layout, assets }, plan)
    assert.deepEqual(errors, [])
  } finally {
    await page.request.delete(url, { headers: { Authorization: 'Bearer ' + ownerKey } })
  }
})

test('a friend can save their submitted district separately from the live game until reload', async (t) => {
  const browser = await launch(t)
  const page = await browser.newPage({ viewport: { width: 320, height: 667 }, hasTouch: true, isMobile: true })
  page.setDefaultTimeout(18000)
  const tap = (name) => page.getByRole('button', { name, exact: typeof name === 'string' }).tap()
  const sample = JSON.parse(await readFile('examples/market/neon-heights.json', 'utf8'))
  sample.layout.items = []
  sample.assets = {}
  const created = await page.request.post(workshop + 'v1/projects', { data: sample })
  assert.equal(created.status(), 201)
  const { id, ownerKey } = await created.json()
  const project = workshop + 'v1/projects/' + id
  const headers = { Authorization: 'Bearer ' + ownerKey }
  try {
    const invite = await page.request.post(project + '/invites', {
      headers,
      data: { base: 1, scope: 'district' },
    })
    const { key } = await invite.json()
    const note = 'Private note for the district owner'
    async function save(button, mode) {
      await tap(button)
      await page.frameLocator('iframe').locator('#hud').waitFor()
      const pending = page.waitForEvent('download')
      await tap('Save HTML')
      const file = await pending
      assert.equal(file.suggestedFilename(), 'Door-' + sample.kit.plot + '-' + mode + '-v1.html')
      const html = await readFile(await file.path(), 'utf8')
      assert.ok(!html.includes(key) && !html.includes(note))
      await tap('Close playtest')
      return page.evaluate((text) => {
        const doc = new DOMParser().parseFromString(text, 'text/html')
        return JSON.parse(doc.getElementById('district').textContent)
      }, html)
    }
    await page.goto(workshop + 'p/' + id + '#invite=' + key)
    await page.locator('[data-piece="relay"]').tap()
    await page.locator('#scene').tap()
    await tap(/District sign/)
    await tap('Use this artwork')
    const draft = await save('Play in 3D', 'draft')
    assert.equal(draft.layout.items.length, 1)
    assert.ok(draft.sign)
    await tap('Send proposal')
    await page.getByLabel('What did you change?').fill(note)
    await tap('Send to owner')
    await page.locator('#badge.sent').waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
    assert.deepEqual(await save('Play my proposal', 'proposal'), draft)
    const live = await save('Live in 3D', 'live')
    assert.deepEqual(live.layout, sample.layout)
    assert.equal(live.sign, undefined)
    await page.reload()
    await page.locator('#badge.visitor').waitFor()
    assert.equal(await page.getByRole('button', { name: 'Play my proposal' }).count(), 0)
  } finally {
    await page.request.delete(project, { headers })
  }
})
