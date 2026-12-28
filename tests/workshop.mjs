import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { launch, origin } from './web.mjs'

const workshop = origin(process.env.WORKSHOP_PORT || 8087)
const click = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).click()
const api = async (page, project) => (await page.request.get(project)).json()
const stage = (page) => page.locator('#scene')

async function download(page, action) {
  const pending = page.waitForEvent('download')
  await action()
  return readFile(await (await pending).path())
}

async function setup(t) {
  const browser = await launch(t, { webgl: false })
  const errors = []
  async function player(w = 1100, h = 790) {
    const page = await browser.newPage({ viewport: { width: w, height: h } })
    page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => errors.push(e.message))
    return page
  }
  const owner = await player()
  await owner.goto(workshop)
  await click(owner, 'Make a copy')
  await owner.getByLabel('Project name').fill('Night <district>')
  await click(owner, 'Create project')
  await owner.locator('#badge.owner').waitFor()
  const id = new URL(owner.url()).pathname.split('/').at(-1)
  const project = workshop + 'v1/projects/' + id
  const token = await owner.evaluate(
    (id) => JSON.parse(localStorage['door.workshop.owners.1'])[id].ownerKey,
    id,
  )
  return { owner, player, errors, project, token, id }
}

async function place(page, x, z, raise = 0) {
  const { width, height } = await stage(page).boundingBox()
  await stage(page).click({
    position: {
      x: ((278.5 + (x - z) * 43) / 600) * width,
      y: ((87.5 + (x + z + 1) * 21 - raise) / 404) * height,
    },
  })
}

test('a builder can submit one private edit. The owner reviews it, publishes, restores and unpublishes', async (t) => {
  const { owner, player, errors, project, token } = await setup(t)
  const guest = await player(390, 844)
  const before = await api(owner, project)
  await click(owner, 'Share & invite')
  await click(owner, 'Invite link')
  await click(owner, 'Create invite link')
  const link = await owner.getByLabel('Contributor invite').inputValue()
  assert.ok(!link.includes(token))
  await click(owner, 'Close')
  await guest.goto(link)
  await guest.locator('#badge.invited').waitFor()
  assert.equal(new URL(guest.url()).hash, '')
  assert.equal(await guest.evaluate(() => document.documentElement.scrollWidth), 390)
  assert.equal(await guest.locator('#tabs button').count(), 0)
  await guest.reload()
  await guest.locator('#badge.invited').waitFor()
  await guest.locator('[data-piece=lantern]').click()
  await place(guest, 3, 5)
  assert.match(await guest.locator('#feedback').textContent(), /clear/)
  await place(guest, 0, 5)
  assert.match(await guest.locator('#summary').textContent(), /9 pieces/)
  await click(guest, 'Undo')
  assert.match(await guest.locator('#summary').textContent(), /8 pieces/)
  await click(guest, 'Redo')
  await click(guest, /District sign/)
  await click(guest, 'Use this artwork')
  await click(guest, 'Send proposal')
  await guest.getByLabel('What did you change?').fill('Light the corner')
  await click(guest, 'Send to owner')
  await guest.locator('#badge.sent').waitFor()
  assert.deepEqual(await api(owner, project), before)
  await click(owner, /^Review/)
  await click(owner, /Light the corner/)
  await click(owner, 'Live v7')
  assert.match(await owner.locator('#summary').textContent(), /8 pieces/)
  await click(owner, 'Proposed')
  assert.match(await owner.locator('#summary').textContent(), /9 pieces/)
  await click(owner, 'Publish version 8')
  await owner.locator('#badge').filter({ hasText: 'v8' }).waitFor()
  const live = await api(owner, project)
  assert.equal(live.layout.items.length, 9)
  assert.equal(live.assets.sign.width, 16)
  const asset = await owner.request.get(new URL(live.assets.sign.href, workshop).href)
  assert.equal(asset.headers()['content-type'], 'image/png')
  await click(owner, 'History')
  await click(owner, /First version/)
  await click(owner, 'Restore version 7')
  await click(owner, 'Confirm restore')
  await owner.locator('#badge').filter({ hasText: 'v9' }).waitFor()
  const restored = await api(guest, project)
  assert.deepEqual(restored.layout.items, before.layout.items)
  assert.deepEqual(restored.assets, {})
  await click(owner, 'Project settings')
  await click(owner, 'Delete project')
  await owner.getByLabel('Type the project name').fill('Night <district>')
  await click(owner, 'Permanently delete')
  await owner.waitForURL(workshop)
  assert.equal((await owner.request.get(project)).status(), 404)
  assert.deepEqual(errors, [])
})

test('the portable editor makes no network requests and a file proposal is checked before it can go live', async (t) => {
  const { owner, player, errors, project, token } = await setup(t)
  await click(owner, 'Share & invite')
  const bytes = await download(owner, () => owner.getByText('Download offline editor').click())
  assert.ok(!bytes.includes(token))
  await click(owner, 'Close')
  const offline = await player(320, 740),
    requests = []
  offline.on('request', (req) => requests.push(req.url()))
  await offline.context().setOffline(true)
  await offline.setContent(bytes.toString('utf8'))
  await offline.locator('#badge.offline').waitFor()
  assert.equal(await offline.evaluate(() => document.documentElement.scrollWidth), 320)
  await offline.locator('[data-piece="_erase"]').click()
  // Remove a tree by its canopy, which overlaps a different row on screen.
  await place(offline, 0, 4, 55)
  assert.match(await offline.locator('#summary').textContent(), /7 pieces/)
  await click(offline, 'Test walk')
  await click(offline, 'Stop')
  await click(offline, 'Save proposal')
  await offline.getByLabel('What did you change?').fill('Move the tree')
  const proposal = await download(offline, () => click(offline, 'Save file'))
  const file = JSON.parse(proposal.toString())
  assert.deepEqual(requests, [])
  assert.ok(!file.layout.items.some((item) => item.piece === 'tree' && item.x === 0 && item.z === 4))
  assert.ok(!proposal.includes(token))
  await click(owner, 'Review')
  const transfer = (buffer) =>
    owner
      .locator('#panel input[type=file]')
      .setInputFiles({ name: 'draft.json', mimeType: 'application/json', buffer })
  await transfer(Buffer.from(JSON.stringify({ ...file, id: 'wrong' })))
  await owner.locator('#toast').filter({ hasText: 'this district' }).waitFor()
  await transfer(proposal)
  await owner.getByText('Move the tree', { exact: true }).waitFor()
  await click(owner, 'Publish version 8')
  await owner.locator('#badge').filter({ hasText: 'v8' }).waitFor()
  assert.deepEqual((await api(owner, project)).layout.items, file.layout.items)
  await owner.request.delete(project, { headers: { Authorization: 'Bearer ' + token } })
  assert.deepEqual(errors, [])
})

test('a sign painter can preview artwork without being able to move or remove pieces', async (t) => {
  const { owner, player, errors, project, token } = await setup(t)
  try {
    const guest = await player(390, 844)
    await click(owner, 'Share & invite')
    await click(owner, 'Invite link')
    await owner.getByLabel('What can they change?').selectOption('texture:sign')
    await click(owner, 'Create invite link')
    await guest.goto(await owner.getByLabel('Contributor invite').inputValue())
    await guest.locator('#badge.invited').waitFor()
    assert.equal(await guest.locator('[data-piece]').count(), 0)
    await place(guest, 0, 5)
    await stage(guest).press('Backspace')
    assert.equal(await guest.getByRole('button', { name: 'Send proposal' }).isDisabled(), true)
    await click(guest, /District sign/)
    await click(guest, 'Use this artwork')
    await click(guest, 'Send proposal')
    await guest.getByLabel('What did you change?').fill('New cat sign')
    await click(guest, 'Send to owner')
    await guest.locator('#badge.sent').waitFor()
    await click(owner, 'Close')
    await click(owner, /^Review/)
    await click(owner, /District sign only/)
    assert.match(await owner.locator('.stats').textContent(), /added0.*removed0.*changed1/)
    assert.deepEqual(errors, [])
  } finally {
    await owner.request.delete(project, { headers: { Authorization: 'Bearer ' + token } })
  }
})
