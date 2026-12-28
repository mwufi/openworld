import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, writeFile, rm, appendFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { checkWorld } from '../tools/check-world.mjs'
import { createWorld, starterManifest } from '../tools/create-world.mjs'
import { recordPreview } from '../tools/record-preview.mjs'

async function project(t, extra = {}) {
  const root = await mkdtemp(join(tmpdir(), 'door-movie-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const game = join(root, 'game')
  const viewer = 'http://localhost:8080'
  const manifest = { ...starterManifest('https://rally.example/'), ...extra }
  createWorld(game, manifest, viewer)
  const { server } = await import(pathToFileURL(join(game, 'serve.mjs')))
  const site = server().listen(0, '127.0.0.1')
  t.after(() => site.close())
  await once(site, 'listening')
  const url = 'http://localhost:' + site.address().port + '/'
  const output = join(game, 'clip')
  const path = join(game, '.well-known', 'door.json')
  return { game, viewer, manifest, url, output, path, site }
}

test(
  'recording a real entrance never activates the game or visits another world',
  { timeout: 90000 },
  async (t) => {
    const { game, viewer, manifest, url, output, path, site } = await project(t, {
      note: 'keep extra fields',
    })
    const requests = []
    site.on('request', (req) => requests.push(req.method + ' ' + req.url))
    await appendFile(
      join(game, 'play', 'main.js'),
      `
door.on('enter', () => door.fail())
requestAnimationFrame(function check(){
  if(door.visible && (door.player || door.active || Math.abs(door.pose.z - 1.1)>0.001)) door.fail()
  requestAnimationFrame(check)
})
`,
    )
    const { engine, preview } = await recordPreview(url + '#pier', output, { attach: true })
    assert.equal(engine, 'Canvas 2D')
    assert.deepEqual(
      requests.filter((value) => !/^GET \/(?:play\/|sdk\/|\.well-known\/)/.test(value)),
      [],
    )
    assert.ok(requests.includes('GET /play/'))
    assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), { ...manifest, preview })
    assert.deepEqual(JSON.parse(await readFile(join(output, 'preview.json'), 'utf8')), { preview })
    const { info } = await checkWorld(url, viewer)
    assert.equal(info.media.poster, url + 'clip/cover.jpg')
    assert.equal(info.media.video, url + 'clip/tour.mp4')
    const jpg = await readFile(join(output, 'cover.jpg'))
    assert.equal(jpg.readUInt16BE(0), 0xffd8)
    assert.ok(jpg.length > 10000 && jpg.length < 2 * 1024 * 1024)
    const video = join(output, 'tour.mp4')
    assert.ok((await stat(video)).size < 8 * 1024 * 1024)
    const streams = JSON.parse(
      execFileSync('ffprobe', ['-loglevel', 'error', '-show_streams', '-of', 'json', video]),
    ).streams
    assert.equal(streams.length, 1)
    const [clip] = streams
    assert.deepEqual(
      [clip.codec_name, clip.width, clip.height, +clip.nb_frames, +clip.duration],
      ['h264', 960, 600, 72, 4],
    )
    await assert.rejects(recordPreview(url, output), /new folder/)
  },
)

test('invalid addresses, unapproved hardware and mismatched projects fail before starting an engine', async (t) => {
  const { url, output, path, site } = await project(t, { requires: ['gpu'] })
  site.on('request', (req) => assert.equal(req.url, '/.well-known/door.json'))
  for (const value of ['https://rally.example/', url + '?private=data', 'http://user:pw@localhost/'])
    await assert.rejects(recordPreview(value, output), /localhost|credentials/)
  await assert.rejects(recordPreview(url + '#gone', output), /No such entrance/)
  await assert.rejects(recordPreview(url, output, { software: true }), /hardware/)
  const source = await readFile(path, 'utf8')
  const other = join(output, '..', '..', 'other-game')
  createWorld(other, starterManifest('https://wrong.example/'), 'http://localhost:8080')
  await assert.rejects(recordPreview(url, join(other, 'clip'), { attach: true }), /differs/)
  assert.equal(await readFile(path, 'utf8'), source)
  await assert.rejects(stat(output), { code: 'ENOENT' })
})

test(
  'a local game that needs an unapproved origin gets no clip or manifest change',
  { timeout: 30000 },
  async (t) => {
    const { game, url, output, path, manifest } = await project(t)
    await writeFile(
      join(game, 'play', 'main.js'),
      `
import {createDoor} from '../sdk/door.js'
const door=createDoor()
fetch('https://external.example/image').finally(()=>door.fail())
`,
    )
    await assert.rejects(recordPreview(url, output, { attach: true }), /unapproved origin/)
    assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), manifest)
    await assert.rejects(stat(output), { code: 'ENOENT' })
  },
)
