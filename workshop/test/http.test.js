import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { Repository } from '../repository.js'
import { service } from '../service.js'
const operator = 'a'.repeat(40)
async function serve(t, options = {}) {
  const repo = new Repository(':memory:')
  const origin = 'https://workshop.example'
  const server = service({ repo, origin, adminKey: operator, ...options })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    repo.close()
  })
  return async (path = '', { method = 'GET', body, bearer, headers = {} } = {}, status = 200) => {
    const { request } = await import('node:http')
    const req = request({
      hostname: '127.0.0.1',
      port: server.address().port,
      path,
      method,
      headers: {
        Host: 'workshop.example',
        ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
    })
    req.end(typeof body === 'string' ? body : JSON.stringify(body))
    const [res] = await once(req, 'response')
    let text = ''
    for await (const chunk of res) text += chunk
    assert.equal(res.statusCode, status, method + ' ' + path + ' ' + text.slice(0, 160))
    return { headers: res.headers, body: text ? JSON.parse(text) : null }
  }
}
const post = (body, bearer = operator, headers) => ({ method: 'POST', body, bearer, headers })
const path = '/v1/projects'
test('only public approved snapshots, media and discovery metadata allow anonymous cross-origin reads', async (t) => {
  const call = await serve(t)
  const discover = await call('/.well-known/door-workshop.json')
  assert.equal(discover.body.creation, 'operator')
  assert.equal(discover.headers['access-control-allow-origin'], '*')
  const { body: owner } = await call(path, post({}), 201)
  const url = path + '/' + owner.id
  const { body: scene, headers } = await call(url, { headers: { Origin: 'https://other.game' } })
  assert.equal(headers['access-control-allow-origin'], '*')
  assert.ok(!JSON.stringify(scene).includes(owner.ownerKey))
  await call(url, { method: 'HEAD' })
  await call(url, { headers: { 'If-None-Match': headers.etag } }, 304)
  await call(url, { method: 'OPTIONS' }, 204)
  const base = scene.revision
  const { body: invite } = await call(url + '/invites', post({ base }, owner.ownerKey))
  const me = await call(url + '/access', { bearer: invite.key })
  assert.equal(me.body.role, 'contributor')
  assert.equal(me.headers['cache-control'], 'no-store')
  assert.equal(me.headers['access-control-allow-origin'], undefined)
  const draft = {
    layout: { ...scene.layout, items: [] },
    note: 'Open plaza',
    assets: { sign: { width: 1, height: 1, rgba: 'AQIDBA==' } },
  }
  const { body: change } = await call(url + '/proposals', post(draft, invite.key))
  const review = url + '/proposals/' + change.id
  await call(review, {}, 401)
  await call(review, { bearer: invite.key }, 403)
  await call(url + '/review', { bearer: owner.ownerKey, headers: { Origin: 'https://other.game' } }, 403)
  const preview = (await call(review, { bearer: owner.ownerKey })).body
  assert.deepEqual(preview.layout, draft.layout)
  assert.deepEqual(preview.assets, draft.assets)
  assert.deepEqual((await call(url)).body, scene)
  await call(url + '/revisions/' + (base + 1), {}, 404)
  const publish = () => call(review + '/publish', post({ base }, owner.ownerKey))
  assert.deepEqual(
    (await Promise.all([publish(), publish()])).map((r) => r.body.revision),
    [base + 1, base + 1],
  )
  const current = await call(url)
  assert.notEqual(current.headers.etag, headers.etag)
  assert.equal(current.body.assets.sign.href, url + '/revisions/' + (base + 1) + '/assets/sign.png')
  assert.deepEqual((await call(url + '/source')).body.assets, draft.assets)
  assert.deepEqual((await call(url + '/layout.json')).body.items, [])
  const pinned = url + '/revisions/' + base
  assert.deepEqual((await call(pinned)).body, scene)
  assert.equal((await call(pinned + '/unreal.json')).body[0].Piece, 'noodles')
  await call(url + '/restore', post({ base, revision: base }, owner.ownerKey), 409)
  await call(url + '/restore', post({ base: base + 1, revision: base }, owner.ownerKey))
  assert.deepEqual((await call(url)).body.layout.items, scene.layout.items)
  await call(url, { method: 'DELETE', bearer: invite.key }, 403)
  await call(url, { method: 'DELETE', bearer: operator })
  await call(pinned, {}, 404)
})

test('creation is restricted to the local demo or an operator with an explicit key', async (t) => {
  const call = await serve(t)
  await call(path, post({}, null), 403)
  await call(path, post({}, operator, { Origin: 'null' }), 403)
  await call(path, post({}, operator, { Host: 'wrong.example' }), 421)
  await call(path, post({}, operator, { 'Content-Type': 'text/plain' }), 415)
  await call(path, post('{"name":"bad"'), 400)
  await call(path, post({ name: 'x'.repeat(400000) }), 413)
  await call(path + '/market?key=secret', {}, 400)
  await call(path, post({ template: 'https://example.org' }), 400)
  await call(path, post({ kit: [{ bad: true }] }), 400)
  assert.throws(() => service({ origin: 'https://example.org', allowLocal: true }), /loopback/)
  assert.throws(() => service({ origin: 'https://example.org', adminKey: 'weak' }), /random/)
  const local = await serve(t, { origin: 'http://localhost:8087', allowLocal: true, adminKey: '' })
  await local(path, post({}, null, { Host: 'localhost:8087', Origin: 'http://localhost:8087' }), 201)
  await local(path, post({}, null, { Host: 'localhost:8087', Origin: 'http://localhost:8082' }), 403)
  await local(path, post({}, null, { Host: 'example.org' }), 421)
})
