import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { Repository } from '../repository.js'
import { Media } from '../media.js'
import { render } from '../render.js'
import { service } from '../service.js'
import { store } from '../objects.js'

async function setup(t, opts = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'door-media-'))
  const repo = new Repository(join(dir, 'workshop.sqlite'))
  const objects = store(dir, process.env.WORKSHOP_TEST_S3 ? process.env : {})
  const media = new Media(repo, objects, opts)
  const server = service({ repo, origin: 'https://studio.test', media })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { id, ownerKey } = repo.create({})
  t.after(async () => {
    server.close()
    await media.drain()
    if (repo.one('SELECT id FROM projects WHERE id=?', id)) repo.remove(id, ownerKey)
    await media.purge()
    repo.close()
    await rm(dir, { recursive: true, force: true })
  })
  async function get(path, headers = {}, code = 200) {
    const req = request({
      hostname: '127.0.0.1',
      port: server.address().port,
      path,
      headers: { host: 'studio.test', ...headers },
    })
    req.end()
    const [res] = await once(req, 'response')
    const chunks = []
    for await (const chunk of res) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    assert.equal(res.statusCode, code, path + ' ' + body.subarray(0, 120))
    assert.equal(res.headers['access-control-allow-origin'], '*')
    return body
  }
  return { repo, media, get, dir, id, ownerKey, path: '/v1/projects/' + id }
}

function previews(t, objects, draw = (_, file) => Buffer.from(file)) {
  const repo = new Repository(':memory:')
  t.after(() => repo.close())
  const { id, ownerKey } = repo.create({})
  const media = new Media(repo, objects, { draw })
  return { repo, media, scene: repo.read(id), remove: () => repo.remove(id, ownerKey) }
}

test('cleanup tries every object and retries only failed removals', async (t) => {
  const attempts = []
  const failure = Error('Storage unavailable')
  const { repo, media, scene, remove } = previews(t, {
    put() {},
    async remove(id, hash) {
      attempts.push(hash)
      if (attempts.length === 1) throw failure
    },
  })
  for (const file of ['poster.png', 'tour.mp4', 'assets/sign.png']) await media.get(scene, file)
  remove()
  await assert.rejects(media.purge(), { name: 'AggregateError', errors: [failure] })
  assert.equal(new Set(attempts).size, 3)
  assert.deepEqual(repo.all('SELECT hash FROM media').map((row) => row.hash), [attempts[0]])
  await media.purge()
  assert.deepEqual(attempts.slice(3), [attempts[0]])
  assert.equal(repo.one('SELECT count(*) AS n FROM media').n, 0)
})

test('deletion blocks pending previews and keeps an unfinished upload tracked for cleanup', async (t) => {
  const uploading = Promise.withResolvers()
  const finish = Promise.withResolvers()
  const stored = new Set()
  const { repo, media, scene, remove } = previews(
    t,
    {
      async put(id, hash) {
        uploading.resolve()
        await finish.promise
        stored.add(hash)
      },
      remove(id, hash) {
        stored.delete(hash)
      },
    },
    (_, file) => (file === 'poster.png' ? Buffer.from(file) : finish.promise),
  )
  const pending = ['poster.png', 'poster.png', 'assets/sign.png'].map((file) =>
    assert.rejects(media.get(scene, file), { status: 404 }),
  )
  await uploading.promise
  remove()
  await media.purge()
  finish.resolve(Buffer.from('sign'))
  await Promise.all(pending)
  assert.equal(stored.size, 1)
  assert.deepEqual(repo.all('SELECT hash FROM media').map((row) => row.hash), [...stored])
  await media.purge()
  assert.equal(stored.size, 0)
  assert.equal(repo.one('SELECT count(*) AS n FROM media').n, 0)
})

function rebuilds(t, ...images) {
  const stored = new Map()
  const objects = {
    get: () => null,
    put: (_, hash, bytes) => stored.set(hash, bytes.toString()),
    remove: (_, hash) => stored.delete(hash),
  }
  const state = previews(t, objects, () => Buffer.from(images.shift()))
  return { ...state, objects, stored }
}

test('a failed cache read keeps the replaced object tracked across cleanup retries', async (t) => {
  const { repo, media, scene, objects, stored, remove } = rebuilds(t, 'old', 'new')
  await media.get(scene, 'poster.png')
  objects.get = () => {
    throw Error('Temporary read error')
  }
  await media.get(scene, 'poster.png')
  assert.deepEqual([...stored.values()], ['old', 'new'])
  const offline = new Media(repo, {
    remove() {
      throw Error('Temporary deletion error')
    },
  })
  await assert.rejects(offline.purge(), AggregateError)
  const restarted = new Media(repo, objects)
  await restarted.purge()
  assert.deepEqual([...stored.values()], ['new'])
  remove()
  await restarted.purge()
  assert.equal(stored.size, 0)
})

test('another file can keep using a replaced preview until its own replacement', async (t) => {
  const { media, scene, stored } = rebuilds(t, 'shared', 'shared', 'poster', 'sign')
  await media.get(scene, 'poster.png')
  await media.get(scene, 'assets/sign.png')
  await media.get(scene, 'poster.png')
  await media.purge()
  assert.deepEqual([...stored.values()], ['shared', 'poster'])
  await media.get(scene, 'assets/sign.png')
  await media.purge()
  assert.deepEqual([...stored.values()], ['poster', 'sign'])
})

test('a new render can reuse bytes while cleanup is removing the same hash', async (t) => {
  const { media, scene, objects, stored } = rebuilds(t, 'old', 'new', 'old')
  await media.get(scene, 'poster.png')
  await media.get(scene, 'poster.png')
  const finish = Promise.withResolvers()
  objects.remove = async (_, hash) => {
    await finish.promise
    stored.delete(hash)
  }
  const purge = media.purge()
  const pending = media.get(scene, 'assets/sign.png')
  finish.resolve()
  await Promise.all([purge, pending])
  assert.deepEqual([...stored.values()], ['new', 'old'])
})

test('one version renders once, supports seeking and can be removed from storage', async (t) => {
  let renders = 0
  const {
    repo: r,
    media,
    id,
    ownerKey: key,
    dir,
    path,
    get,
  } = await setup(t, {
    draw: (...args) => {
      renders++
      return render(...args)
    },
  })
  const { preview } = JSON.parse(await get(path))
  const [first, second] = await Promise.all([get(preview.video), get(path + '/tour.mp4')])
  assert.deepEqual(first, second)
  assert.equal(renders, 1)
  assert.equal(first.subarray(4, 8).toString(), 'ftyp')
  assert.ok(first.indexOf('moov') < first.indexOf('mdat'))
  assert.deepEqual(await get(preview.video, { Range: 'bytes=0-120' }, 206), first.subarray(0, 121))
  assert.deepEqual(await get(preview.video, { Range: 'bytes=-32' }, 206), first.subarray(-32))
  await get(preview.video, { Range: 'bytes=99999999-' }, 416)
  assert.equal(renders, 1)
  const info = spawnSync('ffprobe', ['-v', 'error', '-of', 'json', '-show_streams', 'pipe:0'], {
    input: first,
  })
  assert.equal(info.status, 0)
  const { streams } = JSON.parse(info.stdout)
  assert.equal(streams.length, 1)
  assert.equal(streams[0].codec_name, 'h264')
  assert.equal(streams[0].nb_frames, '72')
  const poster = await loadImage(await get(preview.poster))
  assert.equal(poster.width, 900)
  assert.equal(poster.height, 606)
  const cold = new Media(r, media.store, {
    draw: () => {
      throw Error('Expected a cache hit')
    },
  })
  assert.deepEqual((await cold.get(r.read(id), 'tour.mp4')).bytes, first)
  r.remove(id, key)
  await get(preview.video, {}, 404)
  await media.purge()
  assert.equal(r.one('SELECT count(*) AS n FROM media').n, 0)
  if (!process.env.WORKSHOP_TEST_S3) assert.deepEqual(await readdir(join(dir, 'objects')), [])
})

test('only published textures get a URL. PNGs contain the original colors without file metadata', async (t) => {
  const { repo: r, id, ownerKey: key, path, get } = await setup(t, { video: false })
  const first = JSON.parse(await get(path))
  assert.equal(first.preview.video, undefined)
  await get(path + '/tour.mp4', {}, 404)
  const before = await get(first.preview.poster)
  const assets = { sign: { width: 1, height: 1, rgba: '/38A/w==' } }
  const draft = r.propose(id, key, { layout: first.layout, note: 'Orange sign', assets })
  await get(path + '/assets/sign.png', {}, 404)
  r.publish(id, key, draft.id, { base: first.revision })
  const second = JSON.parse(await get(path))
  assert.notDeepEqual(await get(second.preview.poster), before)
  assert.deepEqual(await get(first.preview.poster), before)
  const png = await get(second.assets.sign.href)
  assert.equal(png.subarray(1, 4).toString(), 'PNG')
  const ctx = createCanvas(1, 1).getContext('2d')
  ctx.drawImage(await loadImage(png), 0, 0)
  assert.deepEqual([...ctx.getImageData(0, 0, 1, 1).data], [255, 127, 0, 255])
  r.restore(id, key, { base: second.revision, revision: first.revision })
  await get(path + '/assets/sign.png', {}, 404)
  assert.deepEqual(await get(second.assets.sign.href), png)
})

test('a generic small kit has a bounded fallback drawing and a large one uses only its poster', async (t) => {
  const { repo: r, media, id } = await setup(t)
  const scene = r.read(id)
  const kit = { ...scene.kit, kit: 'my-kit', columns: 20, rows: 20 }
  const layout = { ...scene.layout, kit: kit.kit }
  const other = r.read(r.create({ kit, layout }).id)
  assert.equal(media.offersVideo(other), false)
  assert.equal((await loadImage(await render(other, 'poster.png'))).width, 900)
  await assert.rejects(media.get(other, 'tour.mp4'), (err) => err.status === 404)
})
