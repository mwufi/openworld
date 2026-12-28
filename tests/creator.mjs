import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { once } from 'node:events'
import { launch } from './web.mjs'
import { editor } from '../workshop/site.js'
import { Repository } from '../workshop/repository.js'
import { service } from '../workshop/service.js'

test('hosted onboarding gives a new creator an independent project and portable owner key', async (t) => {
  const repo = new Repository(':memory:')
  const adminKey = randomBytes(32).toString('base64url')
  const dir = await mkdtemp(join(tmpdir(), 'door-invite-'))
  const paths = []
  let app
  const server = createServer((req, res) => {
    paths.push(req.url)
    app.emit('request', req, res)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    repo.close()
    await rm(dir, { recursive: true, force: true })
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  const site = editor('dist/workshop', repo, { origin, local: false, video: false })
  app = service({ repo, origin, site, adminKey })
  const { stdout, stderr } = await promisify(execFile)(
    process.execPath,
    ['tools/workshop.mjs', 'invite-creator', join(dir, 'private')],
    {
      env: { PATH: process.env.PATH, WORKSHOP_ORIGIN: origin, WORKSHOP_ADMIN_KEY: adminKey },
    },
  )
  const { inviteFile } = JSON.parse(stdout)
  assert.equal((await stat(inviteFile)).mode & 0o777, 0o600)
  const link = (await readFile(inviteFile, 'utf8')).trim()
  assert.ok(link.startsWith(origin + '/#create=dwc_'))
  assert.ok(!(stdout + stderr).includes(adminKey))
  assert.doesNotMatch(stdout + stderr, /dwc_/)
  const browser = await launch(t, { webgl: false })
  const tab = async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    page.setDefaultTimeout(10000)
    return page
  }
  const person = await tab()
  await person.goto(link)
  await person.locator('#badge.sample').waitFor()
  assert.equal(person.url(), origin + '/')
  await person.reload()
  await person.getByText('Make a copy').click()
  await person.getByLabel('Project name').fill('My first level')
  await person.getByText('Create project', { exact: true }).click()
  const download = person.waitForEvent('download')
  await person.getByText('Download owner key', { exact: true }).click()
  const key = await readFile(await (await download).path())
  const owner = JSON.parse(key.toString())
  assert.ok(owner.url.startsWith(origin + '/v1/projects/'))
  assert.match(owner.ownerKey, /^dwo_[\w-]{43}$/)
  assert.ok(!key.includes(adminKey))
  assert.equal(await person.evaluate(() => sessionStorage.getItem('door.workshop.creator')), null)
  const another = await tab()
  await another.goto(link)
  await another.locator('#badge.visitor').waitFor()
  assert.match(await another.locator('#description').textContent(), /was used/)
  assert.equal(await another.getByText('Make a copy').count(), 0)
  await another.getByRole('button', { name: 'My projects' }).click()
  await another
    .locator('dialog input[type=file]')
    .setInputFiles({ name: 'owner.json', mimeType: 'application/json', buffer: key })
  await another.locator('#badge.owner').waitFor()
  assert.equal(another.url(), person.url())
  assert.equal(await another.locator('#name').textContent(), 'My first level')
  assert.ok(!paths.some((p) => p.includes(adminKey) || /dw[oci]_/.test(p)))
})
