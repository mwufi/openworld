import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { Repository } from '../workshop/repository.js'
import { service } from '../workshop/service.js'
import { editor } from '../workshop/site.js'
import { exportHistory } from '../workshop/history.js'
import { launch } from '../../tests/web.mjs'

const click = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).click()
const saved = (page) => page.evaluate(() => JSON.parse(localStorage['door.workshop.owners.1'] || '{}'))
const blockStorage = () => {
  const write = Storage.prototype.setItem
  Storage.prototype.setItem = function (name, value) {
    if (name === 'door.workshop.owners.1') throw new DOMException('Storage full', 'QuotaExceededError')
    write.call(this, name, value)
  }
}

async function setup(t) {
  const repo = new Repository(':memory:')
  let provider
  const server = createServer((req, res) => provider.emit('request', req, res))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    repo.close()
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  const site = editor('dist/workshop', repo, { origin, local: false, video: false })
  provider = service({ repo, origin, site, adminKey: randomBytes(32).toString('base64url') })
  const browser = await launch(t, { webgl: false })
  const context = await browser.newContext({ viewport: { width: 320, height: 667 } })
  context.setDefaultTimeout(10000)
  const page = await context.newPage()
  const requests = []
  page.context().on('request', (req) => requests.push(req))
  await page.goto(origin + '/#create=' + repo.grant().key)
  await page.locator('#badge.sample').waitFor()
  return { origin, repo, page, requests }
}

async function makeCopy(page) {
  await click(page, 'Make a copy')
  await page.getByLabel('Project name').fill('North Quay')
  await click(page, 'Create project')
}

async function backup(page, repo, name = 'Download owner key') {
  const pending = page.waitForEvent('download')
  await click(page, name)
  const { ownerKey, url } = JSON.parse(await readFile(await (await pending).path(), 'utf8'))
  const { id } = repo.ownedProject(ownerKey)
  assert.equal(url, new URL('/v1/projects/' + id, page.url()).href)
  return { ownerKey, id }
}

async function loseReply(page, path) {
  const sent = []
  await page.route(path, async (route) => {
    const request = route.request()
    const digest = request.headers()['door-owner-digest']
    const before = Object.values(await saved(page))
    const res = await route.fetch()
    sent.push({ digest, before, status: res.status(), result: await res.json() })
    await route.abort('internetdisconnected')
  })
  return sent
}

function checkWrite(sent, requests, { id, ownerKey }) {
  assert.equal(sent.length, 1)
  const [{ digest, before, status, result }] = sent
  assert.equal(status, 201)
  assert.equal(result.id, id)
  assert.ok(!Object.hasOwn(result, 'ownerKey'))
  assert.ok(before.some((item) => item.ownerKey === ownerKey))
  assert.equal(digest, createHash('sha256').update(ownerKey).digest('hex'))
  assert.ok(!requests.some((req) => /dw[oci]_/.test(req.url()) || req.postData()?.includes(ownerKey)))
  assert.ok(requests.some((req) => req.url().endsWith('/v1/owned-project') && req.method() === 'GET'))
}

test('a dropped creation reply still gives a one-time creator the working owner key', async (t) => {
  const { origin, repo, page, requests } = await setup(t)
  const sent = await loseReply(page, origin + '/v1/projects')
  await makeCopy(page)
  const owner = await backup(page, repo)
  checkWrite(sent, requests, owner)
  assert.deepEqual(Object.keys(await saved(page)), [owner.id])
  assert.equal(await page.evaluate(() => sessionStorage.getItem('door.workshop.creator')), null)
  await page.reload()
  await page.locator('#badge.owner').waitFor()
  assert.equal(await page.locator('#name').textContent(), 'North Quay')
})

test('a lost history import and failed lookup recover on reload without another upload', async (t) => {
  const { origin, repo, page, requests } = await setup(t)
  const original = repo.create({ name: 'Harbor' })
  const { records } = exportHistory(repo, original.id, original.ownerKey)
  const sent = await loseReply(page, origin + '/v1/projects/import')
  await page.route(origin + '/v1/owned-project', (route) => route.abort(), { times: 1 })
  await click(page, 'My projects')
  await page.locator('input[accept*="ndjson"]').setInputFiles({
    name: 'harbor.ndjson',
    mimeType: 'application/x-ndjson',
    buffer: Buffer.from([...records].join('')),
  })
  await click(page, 'Publish a copy')
  await page.locator('#error').filter({ hasText: 'Reconnect' }).waitFor()
  await click(page, 'Publish a copy')
  await page.locator('#error').filter({ hasText: 'My projects' }).waitFor()
  await page.reload()
  const owner = await backup(page, repo)
  checkWrite(sent, requests, owner)
  assert.notEqual(owner.id, original.id)
  assert.deepEqual(repo.read(owner.id).layout, repo.read(original.id).layout)
  assert.deepEqual(Object.keys(await saved(page)), [owner.id])
})

test('another tab can check a lost project and download its key even when storage fills up', async (t) => {
  const { origin, repo, page, requests } = await setup(t)
  const sent = await loseReply(page, origin + '/v1/projects')
  await page.route(origin + '/v1/owned-project', (route) => route.abort())
  await makeCopy(page)
  await page.locator('#error').filter({ hasText: 'Reconnect' }).waitFor()
  const next = await page.context().newPage()
  await page.close()
  await next.goto(origin)
  await next.evaluate(blockStorage)
  await click(next, 'My projects')
  await click(next, /Check for .*North Quay/)
  const owner = await backup(next, repo, 'Save owner key')
  checkWrite(sent, requests, owner)
})

test('an undelivered request leaves the invite unused until the creator explicitly tries again', async (t) => {
  const { origin, repo, page, requests } = await setup(t)
  const writes = () => requests.filter((request) => request.method() === 'POST').length
  await page.route(origin + '/v1/projects', (route) => route.abort(), { times: 1 })
  await makeCopy(page)
  await page.locator('#error').filter({ hasText: 'Reconnect' }).waitFor()
  await click(page, 'Close')
  await click(page, 'My projects')
  await click(page, /Check for .*North Quay/)
  await click(page, 'Check again')
  await click(page, 'Forget pending key')
  await click(page, 'Close')
  assert.equal(writes(), 1)
  assert.equal(repo.grants().length, 1)
  assert.deepEqual(await saved(page), {})
  await makeCopy(page)
  await backup(page, repo)
  assert.equal(writes(), 2)
  assert.equal(repo.grants().length, 0)
})

for (const mode of ['legacy provider', 'blocked storage', 'removed digest header']) {
  test('creation still backs up the server-issued owner key with ' + mode, async (t) => {
    const { origin, repo, page } = await setup(t)
    if (mode === 'legacy provider')
      await page.route(origin + '/.well-known/door-workshop.json', (route) => route.fulfill({ json: {} }))
    if (mode === 'blocked storage') await page.evaluate(blockStorage)
    const sent = []
    await page.route(origin + '/v1/projects', async (route) => {
      const headers = route.request().headers()
      sent.push(headers['door-owner-digest'])
      delete headers['door-owner-digest']
      const response = await route.fetch({ headers })
      await route.fulfill({ response })
    })
    await makeCopy(page)
    const label = mode === 'blocked storage' ? 'Save owner key' : 'Download owner key'
    const { id } = await backup(page, repo, label)
    assert.equal(sent.length, 1)
    assert.equal(!!sent[0], mode === 'removed digest header')
    assert.deepEqual(Object.keys(await saved(page)), mode === 'blocked storage' ? [] : [id])
  })
}
