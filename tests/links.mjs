import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { example } from '../tools/example.mjs'
import { launch, visit, games, capture } from './web.mjs'

test('copy link shares the entrance without the launch query, even with clipboard access blocked', async (t) => {
  const browser = await launch(t)
  const page = await browser.newPage()
  page.setDefaultTimeout(12000)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(value) {
          if (window.blockCopy) throw Error('Denied')
          window.copied = value
        },
      },
    })
  })
  await page.goto(visit(games[2] + '?launch=PRIVATE#start'))
  await page.locator('#title').filter({ hasText: 'Neon Rally' }).waitFor()
  await page.locator('#share').click()
  assert.equal(await page.evaluate(() => window.copied), games[2] + '#start')
  await page.evaluate(() => {
    window.blockCopy = true
  })
  await page.locator('#share').click()
  assert.equal(await page.locator('#address').inputValue(), games[2] + '#start')
})

test(
  'a fourth developer can link to plain HTML and walk into an existing game without a return link',
  { timeout: 85000 },
  async (t) => {
    const server = example()
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const url = 'http://localhost:' + server.address().port + '/'
    const hits = []
    server.on('request', (req) =>
      hits.push({ url: req.url, referrer: req.headers.referer, auth: req.headers.authorization }),
    )
    t.after(() => server.close())
    const browser = await launch(t)
    const page = await browser.newPage({ viewport: { width: 860, height: 600 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(20000)
    await page.goto(visit(url))
    const key = page.keyboard
    const title = (text) =>
      page.waitForFunction((text) => document.querySelector('#title').textContent === text, text)
    const visible = (text) =>
      page.waitForFunction((text) => document.querySelector('#destination').textContent.includes(text), text)
    const photo = async (name) => {
      if (capture) await page.screenshot({ path: 'previews/' + name + '.png' })
    }
    const cross = async (wait) => {
      await key.down('w')
      try {
        await wait()
      } finally {
        await key.up('w')
      }
    }
    await title('Test track')
    await visible('Clubhouse')
    assert.equal(hits.filter((r) => r.url.startsWith('/?')).length, 0)
    await cross(() => page.getByText('Stay here').waitFor())
    await photo('external')
    assert.equal(hits.filter((r) => r.url.startsWith('/?')).length, 0)
    const popup = page.context().waitForEvent('page')
    await page.getByText('Open in a new tab').click()
    const guest = await popup
    await guest.waitForLoadState()
    assert.equal(guest.url(), url + '?entry=track#lobby/1')
    assert.equal(await guest.evaluate(() => window.opener === null), true)
    assert.equal(await guest.locator('a').getAttribute('href'), games[2] + '#start')
    assert.deepEqual(
      hits.filter((r) => r.url.startsWith('/?')),
      [{ url: '/?entry=track', auth: undefined, referrer: undefined }],
    )
    await guest.close()
    await page.bringToFront()
    await key.press('t')
    await visible('Neon Rally')
    await photo('integration')
    await cross(() => title('Neon Rally'))
    await key.press('t')
    await visible('Test track')
    await cross(() => title('Test track'))
    assert.equal(hits.filter((r) => r.url === '/.well-known/door.json').length, 1)
    await page.locator('#back').click()
    await title('Neon Rally')
    await page.locator('#forward').click()
    await title('Test track')
    await page.locator('#favorite').click()
    await page.reload()
    await title('Test track')
    assert.equal(await page.locator('#favorite').getAttribute('aria-pressed'), 'true')
    assert.deepEqual(errors, [])
  },
)
