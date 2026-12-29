import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { digest, files, s3, store } from '../objects.js'

const bytes = Buffer.from('A reproducible byte sequence')
const hash = digest(bytes)
const id = 'market'
async function roundTrip(bucket) {
  assert.equal(await bucket.get(id, hash), null)
  await bucket.put(id, hash, bytes, 'image/png')
  assert.deepEqual(await bucket.get(id, hash), bytes)
  await bucket.remove(id, hash)
  assert.equal(await bucket.get(id, hash), null)
  await assert.rejects(bucket.get('../test', hash), /name/)
}

test('a local object is served only if the stored bytes still match its name', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'door-storage-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const bucket = files(dir)
  await roundTrip(bucket)
  await writeFile(join(dir, id + '-' + hash), 'changed')
  await assert.rejects(bucket.get(id, hash), /Invalid stored/)
  assert.throws(() => store(dir, { WORKSHOP_S3_BUCKET: 'some-bucket' }), /ENDPOINT/)
})

test('the S3 backend signs path-style requests, checks downloaded bytes and refuses redirects', async (t) => {
  const requests = []
  let value = null,
    redirect = false
  const server = createServer(async (req, res) => {
    requests.push({
      path: req.url,
      auth: req.headers.authorization,
      sha: req.headers['x-amz-content-sha256'],
      method: req.method,
    })
    if (redirect) return res.writeHead(302, { location: '/redirect' }).end()
    if (req.method === 'PUT') {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      value = Buffer.concat(chunks)
      return res.end()
    }
    if (req.method === 'DELETE') {
      value = null
      return res.writeHead(204).end()
    }
    return value ? res.end(value) : res.writeHead(404).end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const options = {
    endpoint: 'http://127.0.0.1:' + server.address().port,
    bucket: 'example',
    region: 'us-east-1',
    accessKeyId: 'test-id',
    secretAccessKey: 'fake-test-secret',
  }
  const bucket = s3(options)
  await roundTrip(bucket)
  assert.deepEqual(
    requests.map((i) => i.method),
    ['GET', 'PUT', 'GET', 'DELETE', 'GET'],
  )
  for (const i of requests) {
    assert.equal(i.path, '/example/door/market-' + hash)
    assert.match(i.auth, /^AWS4-HMAC-SHA256 Credential=test-id\/\d+\/us-east-1\/s3\/aws4_request/)
    assert.ok(!i.auth.includes('fake-test-secret'))
  }
  assert.equal(requests[1].sha, hash)
  value = Buffer.from('changed')
  await assert.rejects(bucket.get(id, hash), /Invalid stored/)
  redirect = true
  await assert.rejects(bucket.get(id, hash))
  assert.ok(requests.every((i) => i.path !== '/redirect'))
  assert.throws(() => s3({ ...options, bucket: '../not-a-bucket' }))
  assert.throws(() => s3({ ...options, endpoint: 'http://public.example' }))
})

test(
  'use a real private test bucket when explicitly configured',
  { skip: !process.env.WORKSHOP_TEST_S3 },
  async () => {
    const bucket = store('', process.env)
    await roundTrip(bucket)
  },
)
