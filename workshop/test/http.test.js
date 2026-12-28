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
    return {
      headers: res.headers,
      body: text && res.headers['content-type'] === 'application/json' ? JSON.parse(text) : text || null,
    }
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

test('creator links start one project and never grant operator, publishing or review rights', async (t) => {
  const call = await serve(t)
  const start = '/v1/creator-invites'
  await call(start, post({}, null), 403)
  await call(start, post({}, operator, { Origin: 'https://other.example' }), 403)
  const { body: first } = await call(start, post({}), 201)
  const { body: other } = await call(start, post({}), 201)
  const info = await call(start + '/access', { bearer: first.key })
  assert.deepEqual(info.body, { id: first.id, expires: first.expires })
  assert.equal(info.headers['access-control-allow-origin'], undefined)
  await call(start, post({}, first.key), 403)
  await call(start, { bearer: first.key }, 403)
  await call(path, post({ script: 'unknown' }, first.key), 400)
  const responses = await Promise.all([
    call(path, post({ name: 'One' }, first.key), 201),
    call(path, post({ name: 'Two' }, other.key), 201),
  ])
  const [a, b] = responses.map((r) => r.body)
  await call(path, post({}, first.key), 403)
  await call(start + '/access', { bearer: first.key }, 403)
  for (const bearer of [first.key, other.key, operator, b.ownerKey]) {
    await call(path + '/' + a.id + '/review', { bearer }, 403)
  }
  await call(path + '/' + a.id + '/review', { bearer: a.ownerKey })
  const { body: third } = await call(start, post({}), 201)
  const list = (await call(start, { bearer: operator })).body
  assert.deepEqual(list.invites, [{ id: third.id, expires: third.expires }])
  await call(start + '/' + third.id, { method: 'DELETE', bearer: b.ownerKey }, 403)
  await call(start + '/' + third.id, { method: 'DELETE', bearer: operator })
  await call(path, post({}, third.key), 403)
})

test('the public API description resolves every schema, path parameter and credential without serving keys', async (t) => {
  const call = await serve(t)
  const { body: meta } = await call('/.well-known/door-workshop.json')
  const { body: api } = await call(meta.openapi)
  assert.equal(api.openapi, '3.1.0')
  assert.equal(api.servers[0].url, meta.origin)
  assert.ok(!JSON.stringify(api).includes(operator))
  const ids = new Set()
  function visit(value) {
    if (!value || typeof value !== 'object') return
    if (value.$ref)
      assert.ok(
        value.$ref
          .slice(2)
          .split('/')
          .reduce((part, key) => part[key], api),
      )
    for (const field of Object.values(value)) visit(field)
  }
  visit(api)
  for (const [path, item] of Object.entries(api.paths)) {
    for (const [method, op] of Object.entries(item)) {
      assert.ok(!ids.has(op.operationId))
      ids.add(op.operationId)
      if (method === 'post') assert.ok(op.requestBody)
      assert.deepEqual(
        op.parameters.map((p) => p.name),
        [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]),
      )
      for (const param of op.parameters) assert.ok(param.schema)
      for (const auth of op.security)
        for (const key of Object.keys(auth)) assert.ok(api.components.securitySchemes[key])
    }
  }
  assert.equal(ids.size, 31)
  assert.match((await call(meta.agents)).body, /https:\/\/workshop.example\/openapi.json/)
  const sdk = await call('/sdk/workshop.js')
  assert.match(sdk.body, /export async function loadDistrict/)
  assert.equal(sdk.headers['access-control-allow-origin'], '*')
  await call('/sdk/repository.js', {}, 404)
})
