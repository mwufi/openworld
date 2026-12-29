import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { launch, origin, games, visit } from '../../tests/web.mjs'

const editor = origin(process.env.WORKSHOP_PORT || 8087)
const game = origin(process.env.MARKET_PORT || 8088)
const sample = JSON.parse(await readFile('examples/market/neon-heights.json', 'utf8'))

async function project(t, data) {
  const browser = await launch(t)
  const page = await browser.newPage({ viewport: { width: 820, height: 540 } })
  page.setDefaultTimeout(35000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  let id, ownerKey
  if (data) {
    const created = await page.request.post(editor + 'v1/projects', { data })
    assert.equal(created.status(), 201)
    ;({ id, ownerKey } = await created.json())
    await page.goto(editor + 'p/' + id)
  } else {
    await page.goto(editor)
    await click('My projects')
    await click(sample.name)
    await click('Create project')
    await page.locator('#badge.owner').waitFor()
    id = page.url().split('/').at(-1)
    ownerKey = await page.evaluate(
      (id) => JSON.parse(localStorage['door.workshop.owners.1'])[id].ownerKey,
      id,
    )
  }
  const api = editor + 'v1/projects/' + id
  t.after(async () => {
    const gone = await fetch(api, { method: 'DELETE', headers: { Authorization: 'Bearer ' + ownerKey } })
    assert.ok(gone.ok)
    assert.deepEqual(errors, [])
  })
  const play = page.getByRole('link', { name: 'Play live' })
  return { page, play, click, world: game + 'p/' + id + '/', api }
}

test(
  'a custom kit can be exported and its live version connects to Rally in both directions',
  { timeout: 145000 },
  async (t) => {
    const { page, play, click, world, api } = await project(t)
    await play.waitFor()
    assert.equal(await play.getAttribute('href'), world)
    await click('Use in a game')
    await click('Export playable site')
    const download = page.waitForEvent('download')
    await click('Download site')
    const files = unzipSync(await readFile(await (await download).path()))
    const { kit, bundled } = JSON.parse(strFromU8(files['game.json']))
    assert.deepEqual(kit, sample.kit)
    assert.deepEqual(bundled.layout, sample.layout)
    assert.equal(JSON.parse(strFromU8(files['.well-known/door.json'])).name, sample.name)
    const title = (name) => page.locator('#title').filter({ hasText: name }).waitFor()
    const walk = async (name) => {
      await page.locator('#destination').filter({ hasText: name }).waitFor()
      await page.keyboard.down('w')
      try {
        await title(name)
      } finally {
        await page.keyboard.up('w')
      }
    }
    const requests = []
    page.on('request', (r) => requests.push(r.url()))
    await page.goto(visit(world))
    await title(sample.name)
    await page.locator('#stats').filter({ hasText: 'v1' }).waitFor()
    assert.ok(requests.includes(api + '/revisions/1'))
    await walk('Neon Rally')
    assert.equal(page.url(), visit(games[2] + '#start'))
    await page.keyboard.press('t')
    await walk(sample.name)
    await page.locator('#stats').filter({ hasText: '3/3 gems' }).waitFor()
    assert.equal(page.url(), visit(world + '#rally'))
  },
)

test(
  'an interior route stays playable privately without advertising walk-through doors',
  { timeout: 65000 },
  async (t) => {
    const kit = { ...sample.kit, meters: 0.1, entry: [2, 3], exit: [4, 3] }
    const layout = { ...sample.layout, items: [] }
    const { page, play, click, world } = await project(t, { ...sample, kit, layout })
    await click('Play in 3D')
    const room = page.frameLocator('iframe')
    await room.locator('#hud').waitFor()
    const district = JSON.parse(await room.locator('#district').textContent())
    assert.deepEqual(district, { name: sample.name, kit, layout })
    await room.locator('canvas').focus()
    await page.keyboard.down('w')
    await room.locator('#score').filter({ hasText: '3/3 gems' }).waitFor()
    await page.keyboard.up('w')
    await click('Close playtest')
    assert.equal(await play.count(), 0)
    assert.equal((await page.request.get(world + '.well-known/door.json')).status(), 404)
    await click('Use in a game')
    await page.getByText(/Use Play in 3D for this layout/).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Export playable site' }).count(), 0)
  },
)
