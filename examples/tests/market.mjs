import test from 'node:test'
import assert from 'node:assert/strict'
import { launch, client, games, origin, visit, capture } from '../../tests/web.mjs'
import { checkWorld } from '../../tools/check-world.mjs'
const workshop = origin(process.env.WORKSHOP_PORT || 8087)
const game = origin(process.env.MARKET_PORT || 8088)
const sample = game + 'p/market/'

test(
  'a player without WebGL gets an on-demand video and a playable alternative',
  { timeout: 50000 },
  async (t) => {
    const b = await launch(t, { webgl: false })
    const page = await b.newPage({ viewport: { width: 390, height: 790 } })
    page.setDefaultTimeout(25000)
    const requests = []
    page.on('request', (req) => requests.push(req.url()))
    await page.goto(visit(sample))
    await page.locator('.media-preview img').waitFor()
    assert.equal(
      requests.some((url) => url.endsWith('.mp4')),
      false,
    )
    await page.getByRole('button', { name: 'Watch preview' }).click()
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0.15)
    assert.equal(
      requests.some((url) => url.startsWith(sample + 'play/')),
      false,
    )
    assert.equal(await page.locator('iframe').count(), 0)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
    await page.getByRole('button', { name: 'Play Neon Rally' }).click()
    await page.locator('#title').filter({ hasText: 'Neon Rally' }).waitFor()
  },
)

test(
  'publisher changes reach the real Three.js game, which can cross into Rally and back',
  { timeout: 145000 },
  async (t) => {
    const b = await launch(t)
    const page = await b.newPage({ viewport: { width: 860, height: 540 } })
    const { request } = page
    page.setDefaultTimeout(44000)
    const viewer = await (await request.get(client + 'client.json')).json()
    if (viewer.workshop) {
      assert.equal(viewer.workshop, workshop)
      assert.equal(viewer.worlds.find((w) => w.name === 'Night Market').href, sample)
    }
    const auth = (key) => ({ Authorization: 'Bearer ' + key })
    const creation = await request.post(workshop + 'v1/projects', { data: { name: 'Sunset District' } })
    assert.equal(creation.status(), 201)
    const { id, ownerKey, revision: base } = await creation.json()
    const project = workshop + 'v1/projects/' + id,
      world = game + 'p/' + id + '/'
    const requests = [],
      errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('request', (req) => requests.push({ url: req.url(), authorization: req.headers().authorization }))
    const title = (name) => page.locator('#title').filter({ hasText: name }).waitFor()
    const gate = (name) => page.locator('#destination').filter({ hasText: name }).waitFor()
    const walk = async (name) => {
      await page.keyboard.down('w')
      try {
        await title(name)
      } finally {
        await page.keyboard.up('w')
      }
    }
    try {
      const { info } = await checkWorld(world, client)
      assert.deepEqual(info.requires, ['webgl2'])
      const initial = await (await request.get(project)).json()
      const layout = { ...initial.layout, items: initial.layout.items.filter((p) => p.piece !== 'arcade') }
      const change = await request.post(project + '/proposals', {
        headers: auth(ownerKey),
        data: {
          layout,
          note: 'Add a pink sign',
          assets: { sign: { width: 1, height: 1, rgba: '/wCu/w==' } },
        },
      })
      assert.ok(change.ok())
      const proposal = await change.json()
      await page.goto(world)
      await page.locator('#stats').filter({ hasText: 'v7' }).waitFor()
      assert.equal(
        requests.some(({ url }) => url.endsWith('/sign.png')),
        false,
      )
      const published = await request.post(project + '/proposals/' + proposal.id + '/publish', {
        headers: auth(ownerKey),
        data: { base },
      })
      assert.ok(published.ok())
      await page.goto(visit(world))
      await title('Sunset District')
      await page.locator('#stats').filter({ hasText: 'v8' }).waitFor()
      await gate('Neon Rally')
      assert.ok(requests.some(({ url }) => url === project + '/revisions/8/assets/sign.png'))
      assert.ok(!requests.some((item) => item.url.includes(ownerKey) || item.authorization))
      if (capture) await page.screenshot({ path: 'previews/market.png' })
      await walk('Neon Rally')
      await page.locator('#count').filter({ hasText: '1' }).waitFor()
      assert.equal(page.url(), visit(games[2] + '#start'))
      await page.keyboard.press('t')
      await gate('Sunset District')
      await walk('Sunset District')
      await page.locator('#stats').filter({ hasText: '3/3 gems' }).waitFor()
      assert.equal(page.url(), visit(world + '#rally'))
      assert.deepEqual(errors, [])
    } finally {
      await request.delete(project, { headers: auth(ownerKey) })
    }
  },
)
