import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { unzipSync, strFromU8 } from 'fflate'
import { checkWorld } from '../../tools/check-world.mjs'
import { launch, origin, games, client, visit } from '../../tests/web.mjs'

test(
  'a portable game can launch, cross to another host and return without Workshop or account access',
  { timeout: 160000 },
  async (t) => {
    const browser = await launch(t)
    const workshop = origin(process.env.WORKSHOP_PORT || 8087)
    const owner = await browser.newPage({ viewport: { width: 390, height: 820 } })
    owner.setDefaultTimeout(28000)
    const button = (name) => owner.getByRole('button', { name, exact: true }).click()
    await owner.goto(workshop)
    await button('Make a copy')
    await owner.getByLabel('Project name').fill('Violet lights')
    await button('Create project')
    await owner.locator('#badge.owner').waitFor()
    const projectID = owner.url().split('/').at(-1)
    const url = workshop + 'v1/projects/' + projectID
    const key = await owner.evaluate(
      (id) => JSON.parse(localStorage['door.workshop.owners.1'])[id].ownerKey,
      projectID,
    )
    const headers = { Authorization: 'Bearer ' + key }
    const dir = await mkdtemp(join(tmpdir(), 'door-site-'))
    t.after(async () => {
      await rm(dir, { recursive: true, force: true })
    })
    try {
      const scene = await (await owner.request.get(url)).json()
      const layout = { ...scene.layout, items: scene.layout.items.filter((p) => p.piece !== 'arcade') }
      const draft = await (
        await owner.request.post(url + '/proposals', {
          headers,
          data: { layout, note: 'A new sign', assets: { sign: { width: 1, height: 1, rgba: '/////w==' } } },
        })
      ).json()
      const published = await owner.request.post(url + '/proposals/' + draft.id + '/publish', {
        headers,
        data: { base: draft.base },
      })
      assert.equal(published.status(), 200)
      await owner.reload()
      await button('Share & invite')
      await button('Play link')
      await button('Export playable site')
      const target = owner.getByLabel('Exit URL (optional)')
      await target.fill('https://game.example/?secret=never')
      await button('Download site')
      await owner.locator('#error').filter({ hasText: 'query' }).waitFor()
      await target.fill(games[2] + '#start')
      await owner.getByLabel('Door label').fill('Race')
      const pending = owner.waitForEvent('download')
      await button('Download site')
      const zip = await readFile(await (await pending).path())
      const files = unzipSync(zip)
      assert.equal(JSON.parse(strFromU8(files['game.json'])).bundled.revision, 8)
      assert.equal(JSON.parse(strFromU8(files['game.json'])).bundled.sign.rgba, '/////w==')
      for (const [name, data] of Object.entries(files)) {
        assert.ok(!name.includes('..') && !name.startsWith('/') && !name.includes('\\'))
        for (const secret of [key, 'secret=never', workshop, projectID])
          assert.ok(!Buffer.from(data).includes(secret))
        const path = join(dir, name)
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, data)
      }
      assert.deepEqual(Buffer.from(files['serve.mjs']), await readFile('examples/market/site/serve.mjs'))
    } finally {
      await owner.request.delete(url, { headers })
      await owner.close()
    }
    const { server } = await import(pathToFileURL(join(dir, 'serve.mjs')).href)
    const app = server()
    app.listen(0, '127.0.0.1')
    await once(app, 'listening')
    t.after(() => app.close())
    const here = origin(app.address().port)
    const { info } = await checkWorld(here, client)
    assert.equal(info.doors[1].href, games[2] + '#start')
    assert.equal(info.name, 'Violet lights')
    const page = await browser.newPage({ viewport: { width: 800, height: 550 } })
    const errors = [],
      requests = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => requests.push(r.url()))
    page.setDefaultTimeout(38000)
    const title = (name) => page.locator('#title').filter({ hasText: name }).waitFor()
    await page.goto(here)
    await title('Violet lights')
    await page.locator('#stats').filter({ hasText: 'v8' }).waitFor()
    await page.locator('#destination').filter({ hasText: 'Neon Rally' }).waitFor()
    await page.keyboard.down('w')
    await title('Neon Rally')
    await page.keyboard.up('w')
    await page.keyboard.press('t')
    await page.locator('#destination').filter({ hasText: 'Violet lights' }).waitFor()
    await page.keyboard.down('w')
    await title('Violet lights')
    await page.keyboard.up('w')
    assert.equal(page.url(), here + '#visit=' + encodeURIComponent(here + '#rally'))
    assert.ok(
      requests.every(
        (u) => [here, games[2]].some((prefix) => u.startsWith(prefix)) || /^(data|blob):/.test(u),
      ),
    )
    await page.goto(visit(here))
    await title('Violet lights')
    await page.locator('#stats').filter({ hasText: 'v8' }).waitFor()
    assert.ok(!requests.some((url) => url.startsWith(workshop)))
    assert.deepEqual(errors, [])
  },
)
