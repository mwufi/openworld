import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createHash, randomBytes } from 'node:crypto'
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
const lookup = '/v1/owned-project'
const savedKey = () => 'dwo_' + randomBytes(32).toString('base64url')
const digest = (key) => createHash('sha256').update(key).digest('hex')
const ownerHeader = (key) => ({ 'Door-Owner-Digest': digest(key) })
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

test('a saved replacement takes effect once and the old rotation request still works', async (t) => {
  const call = await serve(t)
  const { body: owner } = await call(path, post({}), 201)
  const url = path + '/' + owner.id
  const { body: live } = await call(url)
  const { body: invite } = await call(url + '/invites', post({ base: live.revision }, owner.ownerKey))
  await call(url + '/proposals', post({ layout: live.layout, note: 'Private draft' }, invite.key))
  const next = savedKey()
  const body = { nextOwnerDigest: digest(next) }
  const rotate = (data, key = owner.ownerKey, status = 200) => call(url + '/rotate', post(data, key), status)
  for (const bad of [null, [], [body.nextOwnerDigest], 'bad', digest(owner.ownerKey)])
    await rotate({ nextOwnerDigest: bad }, owner.ownerKey, 400)
  await rotate({ ownerKey: next }, owner.ownerKey, 400)
  await rotate(body, invite.key, 403)
  await rotate(body, operator, 403)
  const before = (await call(url + '/review', { bearer: owner.ownerKey })).body
  assert.equal(before.invites.length, 1)
  assert.equal(before.proposals.length, 1)
  const result = await rotate(body)
  assert.deepEqual(result.body, { rotated: true })
  assert.equal(result.headers['cache-control'], 'no-store')
  assert.equal(result.headers['access-control-allow-origin'], undefined)
  for (const bearer of [owner.ownerKey, invite.key, body.nextOwnerDigest])
    await call(url + '/access', { bearer }, 403)
  assert.deepEqual((await call(url + '/review', { bearer: next })).body, {
    history: before.history,
    proposals: [],
    invites: [],
  })
  await rotate(body, owner.ownerKey, 403)
  await rotate(body, next, 400)
  assert.deepEqual((await call(url)).body, live)
  const legacy = await rotate({}, next)
  assert.match(legacy.body.ownerKey, /^dwo_[\w-]{43}$/)
  await call(url + '/access', { bearer: next }, 403)
  await call(url + '/review', { bearer: legacy.body.ownerKey })
})

test('a one-use creator can recover a project with only a locally saved owner key', async (t) => {
  const call = await serve(t)
  const { body: pass } = await call('/v1/creator-invites', post({}), 201)
  const key = savedKey()
  const headers = ownerHeader(key)
  await call(path, post({}, null, headers), 403)
  await call(path, post({ id: 'my-chosen-id' }, pass.key, headers), 400)
  for (const invalid of ['', 'short', 'A'.repeat(64), [digest(key), digest(key)]])
    await call(path, post({}, pass.key, { 'Door-Owner-Digest': invalid }), 400)
  await call(lookup, { bearer: key }, 403)
  const { body: created } = await call(path, post({ name: 'A private key' }, pass.key, headers), 201)
  assert.match(created.id, /^[\w-]{16}$/)
  assert.deepEqual(created, { id: created.id, revision: 7 })
  await call(path, post({}, pass.key, headers), 403)
  const result = await call(lookup, { bearer: key, headers: { Origin: 'https://workshop.example' } })
  assert.deepEqual(result.body, created)
  assert.equal(result.headers['cache-control'], 'no-store')
  assert.equal(result.headers['access-control-allow-origin'], undefined)
  const url = path + '/' + result.body.id
  const { body: invite } = await call(url + '/invites', post({ base: created.revision }, key))
  await call(lookup, {}, 401)
  await call(lookup, post({}, key), 405)
  await call(lookup + '?query=1', { bearer: key }, 400)
  await call(lookup, { bearer: key, headers: { Origin: 'https://game.example' } }, 403)
  for (const bearer of [operator, pass.key, invite.key, digest(key), savedKey()])
    await call(lookup, { bearer }, 403)
  const other = savedKey()
  await call(url + '/rotate', post({ nextOwnerDigest: digest(other) }, key))
  await call(lookup, { bearer: key }, 403)
  assert.deepEqual((await call(lookup, { bearer: other })).body, created)
  await call(url, { method: 'DELETE', bearer: other })
  await call(lookup, { bearer: other }, 403)
})

test('an active owner key cannot be shared by creation, rotation or history import', async (t) => {
  const call = await serve(t)
  const { body: original } = await call(path, post({}), 201)
  const originalUrl = path + '/' + original.id
  const { ownerKey, revision } = original
  const { body: pass } = await call('/v1/creator-invites', post({}), 201)
  await call(path, post({}, pass.key, ownerHeader(ownerKey)), 409)
  const { body: data } = await call(originalUrl + '/history', { bearer: ownerKey })
  const upload = (key) => post(data, pass.key, { 'Content-Type': 'application/x-ndjson', ...ownerHeader(key) })
  await call(path + '/import', upload(ownerKey), 409)
  await call('/v1/creator-invites/access', { bearer: pass.key })
  const key = savedKey()
  // Find the copy without using the ID returned by the import.
  const response = await call(path + '/import', upload(key), 201)
  assert.deepEqual(Object.keys(response.body).sort(), ['id', 'revision'])
  await call('/v1/creator-invites/access', { bearer: pass.key }, 403)
  const { body: copy } = await call(lookup, { bearer: key })
  assert.notEqual(copy.id, original.id)
  assert.deepEqual(copy, response.body)
  assert.equal(copy.revision, revision)
  const url = path + '/' + copy.id
  await call(url + '/invites', post({ base: revision }, key))
  await call(url + '/rotate', post({ nextOwnerDigest: digest(ownerKey) }, key), 409)
  assert.equal((await call(url + '/review', { bearer: key })).body.invites.length, 1)
  assert.deepEqual((await call(lookup, { bearer: ownerKey })).body, { id: original.id, revision })
  const { body: scene } = await call(url)
  const { body: draft } = await call(url + '/proposals', post({ layout: scene.layout, note: 'Update' }, key))
  await call(url + '/proposals/' + draft.id + '/publish', post({ base: revision }, key))
  assert.deepEqual((await call(lookup, { bearer: key })).body, { id: copy.id, revision: revision + 1 })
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
  assert.equal(meta.ownerRecovery, true)
  assert.deepEqual(api.paths[lookup].get.security, [{ owner: [] }])
  for (const url of [path, path + '/import']) {
    const [digest] = api.paths[url].post.parameters
    assert.equal(digest.in, 'header')
    assert.equal(digest.name, 'Door-Owner-Digest')
    assert.equal(digest.required, false)
    assert.equal(digest.schema.pattern, '^[0-9a-f]{64}$')
  }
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
        op.parameters.filter((p) => p.in === 'path').map((p) => p.name),
        [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]),
      )
      for (const param of op.parameters) assert.ok(param.schema)
      for (const auth of op.security)
        for (const key of Object.keys(auth)) assert.ok(api.components.securitySchemes[key])
    }
  }
  assert.equal(ids.size, 35)
  assert.match((await call(meta.agents)).body, /https:\/\/workshop.example\/openapi.json/)
  const sdk = await call('/sdk/workshop.js')
  assert.match(sdk.body, /export async function loadDistrict/)
  assert.equal(sdk.headers['access-control-allow-origin'], '*')
  await call('/sdk/repository.js', {}, 404)
})

test('a history moves all releases between providers without moving credentials or private reviews', async (t) => {
  const a = await serve(t),
    b = await serve(t)
  const {
    body: { id, ownerKey, revision },
  } = await a(path, post({ name: 'Night 🚉' }), 201)
  const project = path + '/' + id
  const { body: live } = await a(project)
  const body = {
    layout: { ...live.layout, items: [] },
    note: 'Private review note',
    assets: { sign: { width: 1, height: 1, rgba: 'AQIDBA==' } },
  }
  const { body: draft } = await a(project + '/proposals', post(body, ownerKey))
  await a(project + '/proposals/' + draft.id + '/publish', post({ base: revision }, ownerKey))
  await a(project + '/restore', post({ base: revision + 1, revision }, ownerKey))
  const { body: invite } = await a(project + '/invites', post({ base: revision + 2 }, ownerKey))
  await a(
    project + '/proposals',
    post({ ...body, note: 'Pending change', layout: { ...body.layout, base: revision + 2 } }, invite.key),
  )
  const history = project + '/history'
  await a(history, {}, 401)
  await a(history, { bearer: invite.key }, 403)
  await a(history, { bearer: ownerKey, headers: { Origin: 'https://example.org' } }, 403)
  const { headers, body: data } = await a(history, { bearer: ownerKey })
  assert.equal(headers['content-type'], 'application/x-ndjson')
  assert.equal(headers['cache-control'], 'no-store')
  assert.equal(headers['access-control-allow-origin'], undefined)
  assert.doesNotMatch(data, /dwo_|dwi_|Private review note|Pending change/)
  assert.equal(data.trim().split('\n').length, 5)
  const { body: pass } = await b('/v1/creator-invites', post({}), 201)
  const copy = path + '/import'
  const send = (payload) => post(payload, pass.key, { 'Content-Type': 'application/x-ndjson' })
  await b(copy, post(data, invite.key), 403)
  await b(copy, post(data, pass.key), 415)
  await b(copy, send(data.slice(0, -49)), 422)
  await b(copy, send(data.replace('AQIDBA==', 'AQIDBQ==')), 422)
  await b(copy, send(data + 'more\n'), 422)
  await b(copy, send(' '.repeat(384 * 1024 + 1)), 413)
  await b('/v1/creator-invites/access', { bearer: pass.key })
  const { body: moved } = await b(copy, send(data.replaceAll('\n', '\r\n')), 201)
  assert.notEqual(moved.id, id)
  assert.notEqual(moved.ownerKey, ownerKey)
  assert.equal(moved.revision, revision + 2)
  await b(copy, send(data), 403)
  const dest = path + '/' + moved.id
  await b(dest + '/review', { bearer: ownerKey }, 403)
  const { body: review } = await b(dest + '/review', { bearer: moved.ownerKey })
  assert.deepEqual(review.proposals, [])
  assert.deepEqual(review.invites, [])
  assert.equal(review.history[0].source, revision)
  for (let i = revision; i <= revision + 2; i++) {
    const file = '/revisions/' + i + '/source'
    const { body: prior } = await a(project + file)
    assert.deepEqual((await b(dest + file)).body, { ...prior, id: moved.id })
  }
  await a(project, { method: 'DELETE', bearer: ownerKey })
  await b(dest + '/restore', post({ base: moved.revision, revision: revision + 1 }, moved.ownerKey))
  assert.deepEqual((await b(dest + '/source')).body.assets, body.assets)
})

test('merge previews need the project owner and carry the exact publication check', async (t) => {
  const request = await serve(t)
  const {
    body: { id, ownerKey, revision },
  } = await request(path, post({}), 201)
  const project = path + '/' + id
  const {
    body: { layout },
  } = await request(project)
  const drafts = project + '/proposals'
  const { body: a } = await request(
    drafts,
    post({ layout: { ...layout, items: layout.items.slice(1) }, note: 'Move stand' }, ownerKey),
  )
  const { body: b } = await request(
    drafts,
    post({ layout, note: 'Sign', assets: { sign: { width: 1, height: 1, rgba: 'AQIDBA==' } } }, ownerKey),
  )
  await request(drafts + '/' + a.id + '/publish', post({ base: revision }, ownerKey))
  const preview = drafts + '/' + b.id + '/merge'
  await request(preview, {}, 401)
  await request(preview, { bearer: operator }, 403)
  const result = await request(preview, { bearer: ownerKey })
  assert.equal(result.headers['cache-control'], 'no-store')
  assert.equal(result.body.from, revision)
  assert.equal(result.body.layout.items.length, layout.items.length - 1)
  assert.equal(result.body.assets.sign.rgba, 'AQIDBA==')
  const { base, merge } = result.body
  const publish = drafts + '/' + b.id + '/publish'
  await request(publish, post({ base }, ownerKey), 409)
  await request(publish, post({ base, merge }, ownerKey))
  assert.equal((await request(project)).body.revision, base + 1)
})
