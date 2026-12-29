import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { once } from 'node:events'
import { launch } from '../../tests/web.mjs'

test('hosted onboarding gives a new creator an independent project and portable owner key', async (t) => {
  const adminKey = randomBytes(32).toString('base64url')
  const dir = await mkdtemp(join(tmpdir(), 'door-invite-'))
  const paths = []
  const socket = createServer()
  socket.listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  const origin = 'http://127.0.0.1:' + port
  await new Promise((resolve) => socket.close(resolve))
  const server = spawn(process.execPath, ['examples/workshop/server.js'], {
    env: {
      PATH: process.env.PATH,
      PORT: String(port),
      HOST: '127.0.0.1',
      WORKSHOP_ORIGIN: origin,
      WORKSHOP_ADMIN_KEY: adminKey,
      MARKET_ORIGIN: '',
      WORKSHOP_DEMO: '0',
      WORKSHOP_VIDEO: '0',
      DOOR_DATA: dir,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const stopped = once(server, 'exit')
  t.after(async () => {
    server.kill('SIGTERM')
    await stopped
    await rm(dir, { recursive: true, force: true })
  })
  const started = await Promise.race([
    once(server.stdout, 'data').then(([line]) => line.toString()),
    stopped.then(() => ''),
  ])
  assert.match(started, /Door Workshop listening/)
  const settings = await fetch(origin + '/settings.json').then((r) => r.json())
  assert.equal(settings.game, null)
  assert.equal(settings.local, false)
  assert.equal(settings.video, false)
  assert.equal(settings.origin, origin)
  const { stdout, stderr } = await promisify(execFile)(
    process.execPath,
    ['examples/tools/workshop.mjs', 'invite-creator', join(dir, 'private')],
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
    page.on('request', (req) => paths.push(req.url()))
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
