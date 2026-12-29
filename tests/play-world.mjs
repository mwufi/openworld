import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { appendFile, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { inspectGame } from '../tools/check-world.mjs'
import { project } from './local-game.mjs'

const execute = promisify(execFile)
const cli = (...args) => execute(process.execPath, ['tools/check-world.mjs', ...args, '--json'])

test('the checker walks from a separate world, moves the preview camera, enters and returns', async (t) => {
  const { manifest, path, url, site } = await project(t)
  const visits = []
  site.on('request', (req) =>
    visits.push([req.method, req.url, req.headers.authorization, req.headers.cookie]),
  )
  manifest.doors[1].href = 'https://other.example/?sensitive=secret#gate'
  await writeFile(path, JSON.stringify(manifest))
  const { stdout } = await cli(url + '#pier', '--play')
  const report = JSON.parse(stdout)
  assert.equal(report.ok, true)
  assert.deepEqual(report.play, {
    engine: 'Canvas 2D',
    entrance: 'pier',
    checks: ['handshake', 'preview', 'camera', 'crossing', 'arrival', 'return'],
  })
  assert.equal(report.doors[1].href, 'https://other.example/#gate')
  assert.ok(!stdout.includes('secret'))
  assert.ok(visits.some(([, name]) => name === '/play/main.js'))
  assert.ok(visits.every(([method, , auth, cookie]) => method === 'GET' && !auth && !cookie))
})

test('the code in docs/add-door.md works as pasted, without the SDK', async (t) => {
  const { game, url, viewer } = await project(t)
  const guide = await readFile(new URL('../docs/add-door.md', import.meta.url), 'utf8')
  const code = guide.match(/## 3\. Add the code\n[^]*?```js\n([^]*?)```/)[1]
  const moving = guide.match(/### Move the player\n[^]*?```js\n([^]*?)```/)[1]
  await rm(join(game, 'sdk'), { recursive: true })
  await writeFile(
    join(game, 'play/main.js'),
    `import { draw } from './draw.js'
${code}
const player = { x: 0, y: 1.6, z: 0 }
const speed = 4
connectDoor({
  start() {},
  place({ x, y, z }) { Object.assign(player, { x, y, z }) },
  move(input, dt) {
    ${moving}
    // Taller than the arrival height, as many games are.
    player.y = 1.8
    return player
  },
  draw(pose) { draw(pose, false) },
})
`,
  )
  const report = await inspectGame(url, viewer, { play: true })
  assert.equal(report.play.engine, 'Web')
  assert.deepEqual(report.play.checks, ['handshake', 'preview', 'camera', 'crossing', 'arrival', 'return'])
})

test('2048 with a door uses the code from the guide and lets a visitor in and out', async (t) => {
  const root = new URL('../examples/2048/', import.meta.url)
  const guide = await readFile(new URL('../docs/add-door.md', import.meta.url), 'utf8')
  const room = await readFile(new URL('play/index.html', root), 'utf8')
  for (const section of ['## 3. Add the code', '## 2D games'])
    assert.ok(room.includes(guide.split(section + '\n')[1].match(/```js\n([^]*?)```/)[1]), section)
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json' }
  const site = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname.replace(/\/$/, '/index.html')
    const data = await readFile(new URL('.' + path, root)).catch(() => null)
    if (!data) return res.writeHead(404).end()
    const type = types[path.split('.').at(-1)] ?? 'application/octet-stream'
    res.writeHead(200, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*' }).end(data)
  }).listen(0, '127.0.0.1')
  t.after(() => site.close())
  await once(site, 'listening')
  const url = 'http://localhost:' + site.address().port + '/#entrance'
  const report = await inspectGame(url, 'http://localhost:8080', { play: true })
  assert.equal(report.name, '2048')
  assert.equal(report.play.checks.at(-1), 'return')
})

test('a blocked way out says where the player stopped, and a blocked file is named', async (t) => {
  const { game, url, viewer } = await project(t)
  const main = join(game, 'play/main.js')
  const source = await readFile(main, 'utf8')
  await writeFile(main, source.replace("if (!open('pier')) ", ''))
  await assert.rejects(inspectGame(url, viewer, { play: true }), (e) => {
    assert.equal(e.step, 'return')
    assert.match(e.message, /stopped 0\.15 m in front of the door, 0\.00 m to the side/)
    return true
  })
  await writeFile(main, source + "\nfetch('https://cdn.example/draco.wasm?key=secret').catch(() => {})\n")
  await assert.rejects(inspectGame(url, viewer, { play: true }), (e) => {
    assert.match(e.message, /GET https:\/\/cdn\.example\/draco\.wasm\./)
    assert.doesNotMatch(e.message, /secret/)
    return true
  })
})

test('a broken spawn reports the first failed step and a fix in JSON', async (t) => {
  const { game, url } = await project(t)
  await appendFile(join(game, 'play/main.js'), "\ndoor.on('enter', () => { door.pose.z = 4 })\n")
  await assert.rejects(cli(url, '--play'), (error) => {
    assert.equal(error.code, 1)
    const report = JSON.parse(error.stdout)
    assert.equal(report.ok, false)
    assert.equal(report.step, 'arrival')
    assert.match(report.error, /arrival pose/)
    assert.equal(report.checks.at(-1), 'crossing')
    return true
  })
})

test(
  'a fixed preview can pass a static check but fails the second camera position',
  { timeout: 30000 },
  async (t) => {
    const { game, url, viewer } = await project(t)
    await appendFile(
      join(game, 'play/main.js'),
      `
const present = door.present
door.present = (pose) => present({ ...pose, yaw: Math.PI })
`,
    )
    assert.equal((await inspectGame(url, viewer)).ok, true)
    await assert.rejects(
      inspectGame(url, viewer, { play: true }),
      (e) => e.step === 'camera' && /camera/.test(e.message),
    )
  },
)

test('play runs only trusted loopback builds and refuses unsupported rendering options', async (t) => {
  const { viewer, url, site } = await project(t, { requires: ['gpu'] })
  const requests = []
  site.on('request', (req) => requests.push(req.url))
  for (const source of ['https://game.example/', url + '?key=private'])
    await assert.rejects(inspectGame(source, viewer, { play: true }), /localhost/)
  await assert.rejects(inspectGame(url, viewer, { software: true }), /--play/)
  assert.equal(requests.length, 0)
  await assert.rejects(inspectGame(url, viewer, { play: true, software: true }), /hardware/)
  assert.ok(!requests.includes('/play/main.js'))
})
