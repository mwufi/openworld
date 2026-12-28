import test from 'node:test'
import assert from 'node:assert/strict'
import { deviceCheck } from '../browser/device.js'
import { parseManifest } from '../browser/manifest.js'
import { checkWorld } from '../tools/check-world.mjs'
const base = 'https://game.example/start/'
const manifest = { name: 'Park', runtime: './play/', protocol: 'doorway/2' }
const parse = (fields) => parseManifest({ ...manifest, ...fields }, base)

test('a manifest can require a renderer and supply optional previews on the same game origin', () => {
  assert.deepEqual(parse({}).requires, [])
  const preview = { poster: './poster.png', video: './tour.mp4' }
  const requires = ['webgl2', 'gpu', 'wasm']
  const game = parse({ requires, preview })
  assert.deepEqual(game.media, { poster: base + 'poster.png', video: base + 'tour.mp4' })
  assert.deepEqual(game.requires, requires)
  for (const invalid of [
    null,
    {},
    'gpu',
    ['gpu', 'gpu'],
    [''],
    ['undefined!'],
    ['WebGL'],
    [7],
    ['x'.repeat(34)],
  ]) {
    assert.throws(() => parse({ requires: invalid }), /requirements/)
  }
  for (const src of [
    'javascript:foo',
    'https://other.example/preview',
    'http://localhost:8080',
    '#lol',
    'https://account:secret@game.example',
  ]) {
    assert.throws(() => parse({ preview: { video: src } }))
  }
})
test('device checks are lazy, cache results, support software WebGL and fail closed for unknown features', async () => {
  const calls = []
  const check = deviceCheck({
    wasm: false,
    checkGL: (hardware) => {
      calls.push(hardware)
      return !hardware
    },
    getAdapter: async () => ({ info: { isFallbackAdapter: true } }),
  })
  assert.deepEqual(await check([]), [])
  assert.deepEqual(calls, [])
  assert.deepEqual(await check(['webgl2']), [])
  assert.deepEqual(await check(['gpu', 'webgl2']), ['hardware graphics acceleration'])
  assert.deepEqual(await check(['gpu', 'webgpu']), ['hardware graphics acceleration'])
  assert.deepEqual(await check(['webgpu', 'wasm', 'new-device']), ['WebAssembly', 'new-device'])
  assert.deepEqual(calls, [false, true])
  assert.deepEqual(
    await deviceCheck({ getAdapter: async () => ({ isFallbackAdapter: false }) })(['gpu', 'webgpu']),
    [],
  )
  assert.deepEqual(await deviceCheck({ getAdapter: async () => null })(['webgpu']), ['WebGPU'])
  assert.deepEqual(await deviceCheck({ getAdapter: async () => ({}) })(['webgpu', 'gpu']), [
    'hardware graphics acceleration',
  ])
})
test('the hosting check verifies preview MIME types, anonymous CORS and response sizes', async () => {
  async function check(headers, media = 'a small response') {
    return checkWorld(base + '?user=private', 'https://viewer.example', async (url, config) => {
      assert.equal(config.credentials, 'omit')
      assert.equal(config.redirect, 'error')
      if (String(url).endsWith('.json'))
        return Response.json(
          { ...manifest, preview: { video: './film.mp4' } },
          { headers: { 'Access-Control-Allow-Origin': '*' } },
        )
      if (String(url).endsWith('play/')) return new Response('', { headers: { 'Content-Type': 'text/html' } })
      return new Response(media, { headers })
    })
  }
  const valid = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'video/mp4' }
  assert.ok(!(await check(valid)).visit.includes('private'))
  await assert.rejects(check({ ...valid, 'Content-Type': 'text/html' }), /MIME/)
  await assert.rejects(check({ ...valid, 'Access-Control-Allow-Origin': 'null' }), /CORS/)
  await assert.rejects(check({ ...valid, 'Content-Length': 9000000 }), /too large/)
  await assert.rejects(check(valid, ''), /empty/)
  for (const headers of [valid, { ...valid, 'Content-Length': 12 }]) {
    let cancelled = false
    const media = new ReadableStream({
      pull(controller) {
        controller.enqueue(new Uint8Array(1024 * 1024))
      },
      cancel() {
        cancelled = true
      },
    })
    await assert.rejects(check(headers, media), /too large/)
    assert.equal(cancelled, true)
  }
})
