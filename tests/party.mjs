import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { launch, games, capture, client, visit } from './web.mjs'
import { example } from '../tools/example.mjs'

test(
  'two guests can meet across origins without authenticating or sharing private URLs',
  { timeout: 120000 },
  async (t) => {
    const server = example()
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())
    const site = 'http://localhost:' + server.address().port + '/'
    const browser = await launch(t)
    const a = await browser.newPage({ viewport: { width: 910, height: 650 } })
    const b = await browser.newPage({ viewport: { width: 840, height: 620 } })
    const traffic = [],
      messages = [],
      errors = []
    for (const page of [a, b]) {
      page.setDefaultTimeout(25000)
      page.on('websocket', (ws) => {
        traffic.push(ws.url())
        ws.on('framesent', (f) => messages.push(JSON.parse(f.payload)))
      })
      page.on('pageerror', (e) => errors.push(e.message))
    }
    const click = (page, name) => page.getByRole('button', { name, exact: true }).click()
    try {
      await a.goto(visit(site + '?private=1'))
      await a.locator('#title').getByText('Test track').waitFor()
      await a.keyboard.press('m')
      assert.equal(traffic.length, 0)
      await click(a, 'Start a party')
      const field = a.getByLabel('Your party code')
      const code = await field.inputValue()
      assert.match(code, /^[\w-]{16}$/)
      await a.keyboard.press('Escape')
      // Use a different home game to verify the invitation doesn't follow
      // anyone or contact the server until the second player opts in.
      await b.route(client + 'client.json', async (route) => {
        const response = await route.fetch()
        await route.fulfill({ response, json: { ...(await response.json()), home: games[2] } })
      })
      await b.goto(client + '#party=' + code)
      await b.getByLabel('Party code', { exact: true }).waitFor()
      assert.equal(b.url(), client)
      assert.equal(traffic.length, 1)
      await click(b, 'Join party')
      await b.getByText('Visit ' + site, { exact: true }).waitFor()
      assert.equal(traffic.length, 2)
      assert.equal(await b.locator('#title').innerText(), 'Neon Rally')
      if (capture) await b.screenshot({ path: 'previews/party.png' })
      await b.getByText('Visit ' + site, { exact: true }).click()
      await b.locator('#title').getByText('Test track').waitFor()
      await a.keyboard.down('w')
      await a.waitForTimeout(650)
      await a.keyboard.up('w')
      await b.locator('.party-pin').waitFor({ state: 'visible' })
      if (capture) await b.screenshot({ path: 'previews/friend.png' })
      await a.keyboard.press('t')
      await a.locator('#destination').getByText('Neon Rally').waitFor()
      await a.keyboard.down('w')
      await a.locator('#title').getByText('Neon Rally').waitFor()
      await a.keyboard.up('w')
      await b.locator('.party-pin').waitFor({ state: 'hidden' })
      await b.keyboard.press('m')
      await b.getByText('Visit ' + games[2], { exact: true }).click()
      await b.locator('#title').getByText('Neon Rally').waitFor()
      await a.keyboard.press('m')
      await click(a, 'Leave party')
      await b.keyboard.press('m')
      await b.getByText('Waiting for someone to join.').waitFor()
      await click(b, 'Leave party')
      for (const m of messages) {
        if (m.type === 'position') {
          assert.deepEqual(Object.keys(m).sort(), ['type', 'world', 'x', 'y', 'z'])
          assert.ok([site, games[2]].includes(m.world))
        } else assert.ok(m.type === 'join' && !('token' in m))
      }
      assert.deepEqual(errors, [])
    } catch (e) {
      console.log(await a.locator('body').innerText(), await b.locator('body').innerText(), errors)
      throw e
    }
  },
)
