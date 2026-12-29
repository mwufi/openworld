import test from 'node:test'
import assert from 'node:assert/strict'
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

test('the message example in PROTOCOL.md works without the SDK', async (t) => {
  const { game, url, viewer } = await project(t)
  const spec = await readFile(new URL('../PROTOCOL.md', import.meta.url), 'utf8')
  const code = spec.match(/### A complete example\n[^]*?```js\n([^]*?)```/)[1]
  await rm(join(game, 'sdk'), { recursive: true })
  await writeFile(
    join(game, 'play/main.js'),
    `import { draw } from './draw.js'
${code}
function drawWorld(pose) { draw(pose, false) }
function movePlayer(p, axes, dt) {
  p.z -= 4 * Math.cos(p.yaw) * axes.forward * dt
  if (!open.has('pier')) p.z = Math.max(0.15, p.z)
  if (!open.has('exit')) p.z = Math.min(7.85, p.z)
}
`,
  )
  const report = await inspectGame(url, viewer, { play: true })
  assert.equal(report.play.engine, 'My engine')
  assert.deepEqual(report.play.checks, ['handshake', 'preview', 'camera', 'crossing', 'arrival', 'return'])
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
