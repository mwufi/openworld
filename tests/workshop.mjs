import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { unzipSync } from 'fflate'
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

// A recipient opens the file in a different browser with no shared WebGL
// process, storage, network or session from the project owner.
async function offlineFile(t, errors, requests, width, height, name, html) {
  const browser = await launch(t)
  const page = await browser.newPage({ viewport: { width, height }, offline: true })
  page.setDefaultTimeout(22000)
  page.on('pageerror', (e) => errors.push(e.message))
  // Give the file a real document location. Creating a sandboxed child
  // inside a never-navigated about:blank can abort Chrome's site check.
  let url
  if (process.env.DOOR_TEST_FILES === '1') {
    const dir = await mkdtemp(join(tmpdir(), 'door-offline-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    const file = join(dir, name)
    await writeFile(file, html)
    url = pathToFileURL(file).href
  } else {
    // Some managed browsers disallow file URLs. Fulfill only the initial
    // navigation in memory and keep the network offline for the whole test.
    url = 'https://offline.example/' + name
    await page.route(url, (route) => route.fulfill({ contentType: 'text/html', body: html }), {
      times: 1,
    })
  }
  page.on('request', (r) => {
    if (!r.isNavigationRequest() || r.url() !== url) requests.push(r.url())
  })
  await page.goto(url)
  return page
}

function importProposal(page, buffer) {
  return page
    .locator('#panel input[type=file]')
    .setInputFiles({ name: 'draft.json', mimeType: 'application/json', buffer })
}

async function setup(t, webgl = false) {
  const browser = await launch(t, { webgl })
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
  await importProposal(owner, Buffer.from(JSON.stringify({ ...file, id: 'wrong' })))
  await owner.locator('#toast').filter({ hasText: 'this district' }).waitFor()
  await importProposal(owner, proposal)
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

test('a public kit works in a separate Three.js project and its bundled preview needs no network', async (t) => {
  const { owner, player, project, token, errors } = await setup(t, true)
  const headers = { Authorization: 'Bearer ' + token }
  try {
    const start = await api(owner, project)
    const layout = { ...start.layout, items: start.layout.items.slice(1) }
    const pending = await owner.request.post(project + '/proposals', {
      headers,
      data: { layout, note: 'Unpublished changes' },
    })
    const proposal = await pending.json()
    await click(owner, 'Use in a game')
    await click(owner, 'Web & API')
    assert.equal(await owner.getByLabel('Project URL').inputValue(), project)
    const sdk = await download(owner, () => owner.getByRole('link', { name: 'Download SDK' }).click())
    assert.equal(sdk.readUInt16BE(0), 0x1f8b)
    const manifest = await api(owner, workshop + '.well-known/door-workshop.json')
    assert.equal(manifest.sdk, '/sdk/door.tgz')
    assert.ok(sdk.equals(await (await owner.request.get(new URL(manifest.sdk, workshop).href)).body()))
    await click(owner, 'Unreal')
    assert.match(await owner.locator('dialog').textContent(), /centimeters/)
    const buffer = await download(owner, () => owner.getByText('Download game kit').click())
    assert.ok(!buffer.includes(token))
    const files = unzipSync(buffer)
    const text = (key) => new TextDecoder().decode(files[key])
    assert.equal(text('Door-LICENSE.txt'), await readFile('sdk/LICENSE', 'utf8'))
    assert.ok(text('Preview.html').includes(text('Door-LICENSE.txt')))
    assert.deepEqual(JSON.parse(text('District.json')).layout, start.layout)
    assert.ok(!text('District.json').includes('Unpublished changes'))
    assert.equal(JSON.parse(text('Unreal.json')).length, 8)
    const offline = await player(390, 800)
    const requests = []
    offline.on('request', (req) => requests.push(req.url()))
    await offline.context().setOffline(true)
    await offline.setContent(text('Preview.html'))
    const model = offline.locator('canvas[data-ready]')
    await model.waitFor({ timeout: 20000 })
    assert.equal(await offline.locator('h1').textContent(), 'Night <district>')
    const before = await model.screenshot()
    await model.press('ArrowRight')
    assert.notDeepEqual(await model.screenshot(), before)
    assert.deepEqual(requests, [])

    const publish = await owner.request.post(project + '/proposals/' + proposal.id + '/publish', {
      headers,
      data: { base: proposal.base },
    })
    assert.ok(publish.ok())
    // A new project supplies only Three.js. Everything else must come from the zip.
    const game = await player()
    for (const name of ['three.module.js', 'three.core.js']) {
      files[name] = await readFile('node_modules/three/build/' + name)
    }
    const server = createServer((req, res) => {
      const name = req.url.slice(1)
      if (!name) {
        res.writeHead(200, { 'Content-Type': 'text/html' })
        return res.end('<script type="importmap">{"imports":{"three":"/three.module.js"}}</script>')
      }
      if (!Object.hasOwn(files, name)) return res.writeHead(404).end()
      res.writeHead(200, { 'Content-Type': 'text/javascript' })
      res.end(files[name])
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())
    await game.goto(origin(server.address().port))
    const inspect = (source) =>
      game.evaluate(async (source) => {
        const { createDistrict } = await import('/door/three.js')
        const obj = await createDistrict({ source })
        const { placements, revision, source: read } = obj.userData
        return [obj.isGroup, obj.children.some((c) => c.isInstancedMesh), read, revision, placements.length]
      }, source)
    assert.deepEqual(await inspect('latest'), [true, true, 'latest', 8, 7])
    assert.deepEqual(await inspect('pinned'), [true, true, 'pinned', 7, 8])
    await game.context().setOffline(true)
    assert.deepEqual(await inspect('latest'), [true, true, 'bundled', 7, 8])
    assert.deepEqual(errors, [])
  } finally {
    await owner.request.delete(project, { headers })
  }
})

test('unsent work survives reload and a different release cannot accidentally erase it', async (t) => {
  const { owner, project, token, errors } = await setup(t)
  const headers = { Authorization: 'Bearer ' + token }
  try {
    await owner.locator('[data-piece=lantern]').click()
    await place(owner, 0, 5)
    const draft = owner.locator('#badge.draft')
    await draft.waitFor()
    await owner.reload()
    await draft.waitFor()
    assert.match(await owner.locator('#summary').textContent(), /9 pieces/)
    const scene = await api(owner, project)
    const savedBefore = await download(owner, () => click(owner, 'Download draft'))
    const change = await owner.request.post(project + '/proposals', {
      headers,
      data: {
        layout: { ...scene.layout, items: [] },
        assets: { sign: { width: 1, height: 1, rgba: '/////w==' } },
        note: 'Empty plaza',
      },
    })
    const { id, base } = await change.json()
    await click(owner.locator('#tabs'), /^Review/)
    await click(owner, /Empty plaza/)
    assert.equal(await owner.getByText('Publish version 8').count(), 0)
    await click(owner, 'Back to my edits')
    assert.match(await owner.locator('#summary').textContent(), /9 pieces/)
    const res = await owner.request.post(project + '/proposals/' + id + '/publish', {
      headers,
      data: { base },
    })
    assert.ok(res.ok())
    await owner.reload()
    const saved = await download(owner, () => click(owner, 'Save earlier draft'))
    assert.deepEqual(saved, savedBefore)
    const proposal = JSON.parse(saved)
    assert.equal(proposal.protocol, 'door-proposal/1')
    assert.equal(proposal.id, scene.id)
    assert.equal(proposal.layout.items.length, 9)
    assert.ok(!saved.includes(token))
    assert.match(await owner.locator('#summary').textContent(), /0 pieces/)
    const live = await api(owner, project)
    assert.equal(live.revision, 8)
    await click(owner, 'Review')
    await owner.getByText(/No proposals yet/).waitFor()
    const broken = { ...proposal, assets: { sign: { width: 1, height: 1, rgba: '' } } }
    await importProposal(owner, Buffer.from(JSON.stringify(broken)))
    await owner
      .locator('#toast')
      .filter({ hasText: /base64 RGBA/ })
      .waitFor()
    await importProposal(owner, saved)
    await owner.getByText(proposal.note, { exact: true }).waitFor()
    assert.match(await owner.locator('.stats').textContent(), /added1.*removed0.*changed0/)
    assert.equal(await owner.locator('.asset canvas').count(), 0)
    assert.deepEqual(await api(owner, project), live)
    const review = await (await owner.request.get(project + '/review', { headers })).json()
    assert.equal(review.proposals.length, 1)
    assert.equal(review.proposals[0].base, 8)
    assert.deepEqual(errors, [])
  } finally {
    await owner.request.delete(project, { headers })
  }
})

test('a friend can save an unsent artwork removal after the invite closes', async (t) => {
  const { owner, player, project, token, errors } = await setup(t)
  const headers = { Authorization: 'Bearer ' + token }
  async function publish(layout, assets, note) {
    const response = await owner.request.post(project + '/proposals', {
      headers,
      data: { layout, assets, note },
    })
    const { id, base } = await response.json()
    const result = await owner.request.post(project + '/proposals/' + id + '/publish', {
      headers,
      data: { base },
    })
    assert.ok(result.ok())
  }
  try {
    const sign = { width: 1, height: 1, rgba: '/////w==' }
    await publish((await api(owner, project)).layout, { sign }, 'Put up a sign')
    const scene = await api(owner, project)
    const invite = await owner.request.post(project + '/invites', {
      headers,
      data: { base: scene.revision, scope: 'texture:sign' },
    })
    const { key } = await invite.json()
    const guest = await player(390, 844)
    await guest.goto(owner.url() + '#invite=' + key)
    await guest.locator('#badge.invited').waitFor()
    await click(guest, /District sign/)
    await click(guest, 'Remove')
    const early = await download(guest, () => click(guest, 'Download draft'))
    assert.deepEqual(JSON.parse(early).assets, { sign: null })
    const review = async () => (await owner.request.get(project + '/review', { headers })).json()
    assert.equal((await review()).invites[0].used, null)
    assert.equal((await review()).proposals.length, 0)
    await publish({ ...scene.layout, items: [] }, {}, 'Empty plaza')
    const live = await api(owner, project)
    await click(guest, 'Send proposal')
    await guest.getByLabel('What did you change?').fill('Take down the old sign')
    await click(guest, 'Send to owner')
    await guest.locator('#error:not([hidden])').waitFor()
    const saved = await download(guest, () => click(guest, 'Save proposal file'))
    assert.ok(!saved.includes(token) && !saved.includes(key))
    assert.deepEqual(JSON.parse(saved), { ...JSON.parse(early), note: 'Take down the old sign' })
    assert.equal((await review()).proposals.length, 0)
    await guest.reload()
    await guest.locator('#badge.visitor').waitFor()
    assert.equal(await guest.getByText('Download draft').count(), 0)
    assert.match(await guest.locator('#summary').textContent(), /0 pieces/)
    assert.equal(await guest.locator('.asset canvas').count(), 1)
    await owner.reload()
    await click(owner, 'Review')
    await importProposal(owner, saved)
    await owner.getByText('Take down the old sign', { exact: true }).waitFor()
    assert.match(await owner.locator('.stats').textContent(), /added0.*removed0.*changed1/)
    assert.equal(await owner.locator('.asset canvas').count(), 0)
    await click(owner, 'Live v9')
    assert.equal(await owner.locator('.asset canvas').count(), 1)
    assert.deepEqual(await api(owner, project), live)
    assert.deepEqual(errors, [])
  } finally {
    await owner.request.delete(project, { headers })
  }
})

async function replaceKey(page) {
  await click(page, 'Project settings')
  await click(page, 'Replace owner key')
  await click(page, 'Replace key')
}
const storedOwner = (page, id) =>
  page.evaluate((id) => JSON.parse(localStorage['door.workshop.owners.1'])[id], id)
const blockOwnerWrites = () => {
  const write = Storage.prototype.setItem
  Storage.prototype.setItem = function (name, value) {
    if (name === 'door.workshop.owners.1') throw new DOMException('Storage full', 'QuotaExceededError')
    return write.call(this, name, value)
  }
}

test('the owner keeps access if a key replacement request or its reply goes missing', async (t) => {
  const { owner, id, token, project, errors } = await setup(t)
  const attempts = []
  let key = token
  try {
    await owner.route(project + '/rotate', async (route) => {
      attempts.push(route.request().postDataJSON())
      if (attempts.length === 2) await route.fetch()
      await route.abort('internetdisconnected')
    })
    const warning = owner.locator('#error:not([hidden])').filter({ hasText: /Reconnect/ })
    await replaceKey(owner)
    await warning.waitFor()
    const { ownerKey, pendingOwnerKey } = await storedOwner(owner, id)
    assert.equal(ownerKey, token)
    assert.match(pendingOwnerKey, /^dwo_[\w-]{43}$/)
    const nextOwnerDigest = createHash('sha256').update(pendingOwnerKey).digest('hex')
    assert.deepEqual(attempts, [{ nextOwnerDigest }])
    await owner.reload()
    await owner.locator('#badge.owner').waitFor()
    assert.equal((await storedOwner(owner, id)).ownerKey, token)

    // This time the write reaches the server. Stay offline for the immediate access check too.
    await owner.route(project + '/access', (route) => route.abort('internetdisconnected'), { times: 1 })
    await replaceKey(owner)
    await warning.waitFor()
    key = pendingOwnerKey
    await owner.reload()
    const file = JSON.parse(await download(owner, () => click(owner, 'Download owner key')))
    assert.deepEqual(file, { url: project, ownerKey: key })
    const saved = await storedOwner(owner, id)
    assert.equal(saved.ownerKey, key)
    assert.equal(saved.pendingOwnerKey, undefined)
    assert.deepEqual(attempts, [{ nextOwnerDigest }, { nextOwnerDigest }])
    const access = async (k) =>
      (await owner.request.get(project + '/access', { headers: { Authorization: 'Bearer ' + k } })).status()
    assert.equal(await access(token), 403)
    assert.equal(await access(key), 200)
    assert.deepEqual(errors, [])
  } finally {
    await owner.request.delete(project, { headers: { Authorization: 'Bearer ' + key } })
  }
})

test('key replacement checks storage before sending and accepts a legacy provider response', async (t) => {
  const { owner, id, token, project, errors } = await setup(t)
  let key = token
  let requests = 0
  try {
    await owner.route(project + '/rotate', async (route) => {
      requests++
      const response = await route.fetch({ postData: '{}' })
      key = (await response.json()).ownerKey
      await route.fulfill({ response })
    })
    await owner.evaluate(blockOwnerWrites)
    await replaceKey(owner)
    await owner
      .locator('#error:not([hidden])')
      .filter({ hasText: /Allow browser storage/ })
      .waitFor()
    assert.equal(requests, 0)
    await owner.reload()
    await replaceKey(owner)
    const file = JSON.parse(await download(owner, () => click(owner, 'Download owner key')))
    assert.equal(requests, 1)
    assert.notEqual(key, token)
    assert.equal(file.ownerKey, key)
    assert.equal((await storedOwner(owner, id)).ownerKey, key)
    await owner.reload()
    await owner.locator('#badge.owner').waitFor()
    assert.deepEqual(errors, [])
  } finally {
    await owner.request.delete(project, { headers: { Authorization: 'Bearer ' + key } })
  }
})

test('a lost reply can be confirmed immediately even if storage later fills up', async (t) => {
  const { owner, id, project, token, errors } = await setup(t)
  let key = token
  try {
    await owner.route(project + '/rotate', async (route) => {
      key = (await storedOwner(owner, id)).pendingOwnerKey
      await route.fetch()
      await owner.evaluate(blockOwnerWrites)
      await route.abort('connectionclosed')
    })
    await replaceKey(owner)
    await owner.getByText(/Download the new key now/).waitFor()
    const file = JSON.parse(await download(owner, () => click(owner, 'Download owner key')))
    assert.equal(file.ownerKey, key)
    await owner.reload()
    await owner.locator('#badge.owner').waitFor()
    assert.equal((await storedOwner(owner, id)).ownerKey, key)
    assert.deepEqual(errors, [])
  } finally {
    await owner.request.delete(project, { headers: { Authorization: 'Bearer ' + key } })
  }
})

test('an owner can carry published history to a fresh browser and recover an old layout under a new key', async (t) => {
  const { owner, player, errors, project, token } = await setup(t)
  const headers = { Authorization: 'Bearer ' + token }
  const dest = await player(360, 780)
  let backup
  try {
    const { layout } = await api(owner, project)
    const proposal = await owner.request.post(project + '/proposals', {
      headers,
      data: { layout: { ...layout, items: [] }, note: 'A private note' },
    })
    const { id } = await proposal.json()
    const release = await owner.request.post(project + '/proposals/' + id + '/publish', {
      headers,
      data: { base: layout.base },
    })
    assert.equal(release.status(), 200)
    await owner.reload()
    await click(owner, 'History')
    const archive = await download(owner, () => click(owner, 'Download history'))
    assert.ok(!archive.includes('private note') && !archive.includes(token))
    await dest.goto(workshop)
    await click(dest, 'My projects')
    const pick = async (buffer) => {
      await dest
        .locator('input[accept*="ndjson"]')
        .setInputFiles({ name: 'market.ndjson', mimeType: 'application/x-ndjson', buffer })
    }
    await pick(archive)
    await dest.getByText(/Every version will be public/).waitFor()
    assert.ok((await dest.locator('#body').textContent()).includes('2 releases'))
    assert.equal(await dest.evaluate(() => document.documentElement.scrollWidth), 360)
    await click(dest, 'Cancel')
    await pick(archive.subarray(0, -57))
    await click(dest, 'Publish a copy')
    await dest.locator('#error:not([hidden])').waitFor()
    await click(dest, 'Cancel')
    await pick(archive)
    await click(dest, 'Publish a copy')
    backup = JSON.parse((await download(dest, () => click(dest, 'Download owner key'))).toString())
    assert.notEqual(backup.url, project)
    assert.notEqual(backup.ownerKey, token)
    assert.deepEqual((await api(dest, backup.url)).layout.items, [])
    await click(dest, 'History')
    await click(dest, /Imported version 7/)
    await click(dest, 'Restore version 7')
    await click(dest, 'Confirm restore')
    await dest.locator('#badge').filter({ hasText: 'v9' }).waitFor()
    assert.deepEqual((await api(dest, backup.url)).layout.items, layout.items)
    assert.deepEqual((await api(owner, project)).layout.items, [])
    assert.deepEqual(errors, [])
  } finally {
    await owner.request.delete(project, { headers })
    if (backup)
      await dest.request.delete(backup.url, { headers: { Authorization: 'Bearer ' + backup.ownerKey } })
  }
})

test(
  'a proposal and an unsent offline edit can be played and shared without publishing',
  { timeout: 105000 },
  async (t) => {
    const { owner, errors, project, token } = await setup(t, true)
    owner.setDefaultTimeout(18000)
    const headers = { Authorization: 'Bearer ' + token }
    // Keep the original browser failure visible even if the page has gone away.
    t.after(async () => {
      const r = await fetch(project, { method: 'DELETE', headers, redirect: 'error' })
      await r.body.cancel()
    })
    const original = await api(owner, project)
    const layout = { ...original.layout, items: original.layout.items.slice(1) }
    const sign = { width: 1, height: 1, rgba: 'AQIDBA==' }
    const note = 'Private comment from builder'
    const sent = await owner.request.post(project + '/proposals', {
      headers,
      data: { layout, note, assets: { sign } },
    })
    assert.equal(sent.status(), 200)
    await click(owner, /^Review/)
    await click(owner, new RegExp(note))
    await click(owner, 'Play in 3D')
    const testRoom = owner.frameLocator('iframe')
    assert.equal(await owner.locator('iframe').getAttribute('sandbox'), 'allow-scripts')
    await testRoom.locator('#hud').waitFor()
    assert.deepEqual(JSON.parse(await testRoom.locator('#district').textContent()), {
      name: original.name,
      layout,
      sign,
    })
    assert.match(await owner.locator('.playtest strong').textContent(), /Proposal/)
    const saved = await download(owner, () => click(owner, 'Save HTML'))
    assert.ok(!saved.includes(token) && !saved.includes(note) && !saved.includes(project))
    await click(owner, 'Close playtest')
    await owner.locator('iframe').waitFor({ state: 'detached' })
    assert.deepEqual(await api(owner, project), original)
    const requests = []
    const recipient = (...args) => offlineFile(t, errors, requests, ...args)
    const portable = await owner.request.get(owner.url() + '/builder.html')
    const editor = await recipient(344, 760, 'Builder.html', await portable.body())
    assert.equal(await editor.getByRole('button', { name: 'Layouts' }).count(), 0)
    await editor.locator('[data-piece="_erase"]').click()
    await place(editor, 0, 4, 55)
    await click(editor, 'Play in 3D')
    const draft = editor.frameLocator('iframe')
    await draft.locator('#hud').waitFor()
    assert.equal(await editor.locator('.playtest strong').textContent(), 'Draft')
    const data = JSON.parse(await draft.locator('#district').textContent())
    assert.equal(data.layout.items.length, 7)
    assert.equal(await draft.locator('#stick').isVisible(), true)
    await draft.getByRole('button', { name: 'Festival' }).click()
    await draft.getByRole('button', { name: 'Calm' }).waitFor()
    await click(editor, 'Close playtest')
    await editor.locator('iframe').waitFor({ state: 'detached' })
    await editor.context().browser().close()
    const friend = await recipient(420, 720, 'Play.html', saved)
    await friend.locator('#hud').waitFor()
    await friend.keyboard.down('w')
    try {
      await friend.getByRole('button', { name: 'Play again' }).waitFor()
    } finally {
      if (!friend.isClosed()) await friend.keyboard.up('w')
    }
    assert.equal(await friend.locator('#score').textContent(), '3/3 gems')
    await click(friend, 'Play again')
    await friend.locator('#score').filter({ hasText: '0/3 gems' }).waitFor()
    assert.deepEqual(requests, [])
    assert.deepEqual(errors, [])
    assert.deepEqual(await api(owner, project), original)
  },
)

test('a new version can carry a friend’s sign forward and leave the live stalls untouched', async (t) => {
  const { owner, errors, project, token, id } = await setup(t)
  const headers = { Authorization: 'Bearer ' + token }
  const { layout } = await api(owner, project)
  const sign = { width: 1, height: 1, rgba: 'AQIDBA==' }
  const proposed = async (data) => {
    const answer = await owner.request.post(project + '/proposals', { headers, data })
    assert.ok(answer.ok())
    return (await answer.json()).id
  }
  try {
    const change = await proposed({
      layout: { ...layout, items: layout.items.slice(1) },
      note: 'Remove the bar',
    })
    await proposed({ layout, note: 'New lettering', assets: { sign } })
    await owner.request.post(project + '/proposals/' + change + '/publish', { headers, data: { base: 7 } })
    await owner.reload()
    await click(owner, /^Review/)
    await click(owner, /New lettering/)
    assert.equal(await owner.getByRole('button', { name: /Publish version/ }).count(), 0)
    await click(owner, 'Combine with v8')
    await owner.getByText('Combined edits').waitFor()
    assert.match(await owner.locator('#summary').textContent(), /7 pieces/)
    assert.equal((await api(owner, project)).revision, 8)
    await click(owner, 'View original proposal')
    await owner.getByRole('button', { name: 'Combine with v8' }).waitFor()
    assert.match(await owner.locator('#summary').textContent(), /8 pieces/)
    await click(owner, 'Combine with v8')
    await click(owner, 'Publish version 9')
    await owner.locator('#badge').filter({ hasText: 'v9' }).waitFor()
    const combined = await api(owner, project + '/source')
    assert.deepEqual(combined.layout.items, layout.items.slice(1))
    assert.deepEqual(combined.assets.sign, sign)
    await click(owner, /^Review/)
    const file = {
      protocol: 'door-proposal/1',
      id,
      layout: { ...layout, items: layout.items.slice(0, -1) },
      assets: { sign: null },
      note: 'From an old file',
    }
    await owner.locator('#panel input[type=file]').setInputFiles({
      name: 'proposal.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(file)),
    })
    await owner.getByText('From an old file').waitFor()
    assert.match(await owner.locator('#summary').textContent(), /6 pieces/)
    assert.equal((await api(owner, project)).revision, 9)
    await click(owner, 'Publish version 10')
    await owner.locator('#badge').filter({ hasText: 'v10' }).waitFor()
    const latest = await api(owner, project + '/source')
    assert.deepEqual(latest.layout.items, layout.items.slice(1, -1))
    assert.deepEqual(latest.assets.sign, sign)
    assert.deepEqual(errors, [])
  } finally {
    await owner.request.delete(project, { headers })
  }
})

test(
  'the personal offline editor can build, reopen and share a district with no network',
  { timeout: 85000 },
  async (t) => {
    const errors = [],
      requests = []
    const file = await fetch(workshop + 'p/market/builder.html')
    assert.ok(file.ok)
    const page = await offlineFile(
      t,
      errors,
      requests,
      360,
      750,
      'Door-Workshop.html',
      Buffer.from(await file.arrayBuffer()),
    )
    const choose = (name) => click(page, name)
    await choose('Layouts')
    await choose('Neon Heights')
    const sample = JSON.parse(await readFile('examples/market/neon-heights.json', 'utf8'))
    assert.deepEqual(JSON.parse(await download(page, () => choose('Save layout'))), sample)
    await choose('Layouts')
    await choose('New district')
    await page.getByLabel('District name').fill('My port')
    await choose('Continue')
    await page.locator('[data-piece="relay"]').click()
    await stage(page).click()
    await choose('Layouts')
    await choose('Night Market')
    await choose('Keep editing')
    assert.equal(await page.locator('#name').textContent(), 'My port')
    await choose('Layouts')
    await choose('Night Market')
    const saved = await download(page, () => choose('Save and switch'))
    const project = JSON.parse(saved)
    assert.equal(project.layout.items.length, 1)
    assert.equal(project.kit.plot, 'my-port')
    assert.equal(await page.locator('#name').textContent(), 'Night Market')
    await choose('Layouts')
    const input = page.locator('dialog input[type=file]')
    const open = (buffer) =>
      input.setInputFiles({ name: 'custom.json', mimeType: 'application/json', buffer })
    await open(Buffer.from('{"name":"Missing kit"}'))
    await page.locator('#error').filter({ hasText: 'Choose a layout' }).waitFor()
    await open(saved)
    await page.locator('#name').filter({ hasText: 'My port' }).waitFor()
    assert.deepEqual(JSON.parse(await download(page, () => choose('Save layout'))), project)
    await choose('Play in 3D')
    await page.frameLocator('iframe').locator('#hud').waitFor()
    const game = await download(page, () => choose('Save HTML'))
    const friend = await offlineFile(t, errors, requests, 420, 700, 'Port.html', game)
    await friend.locator('#hud').waitFor()
    assert.deepEqual(JSON.parse(await friend.locator('#district').textContent()), {
      name: project.name,
      kit: project.kit,
      layout: project.layout,
    })
    assert.deepEqual(errors, [])
    assert.deepEqual(requests, [])
  },
)
