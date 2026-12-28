import assert from 'node:assert/strict'
import test from 'node:test'
import { checkWorkshop } from '../tools/check-workshop.mjs'
import kit from '../examples/market/kit.json' with { type: 'json' }
import layout from '../examples/market/layout.json' with { type: 'json' }

const origin = 'https://independent.example'
const root = '/v1/projects/market'
const pin = root + '/revisions/7'
const protocol = 'door-workshop/1'
const scene = {
  id: 'market',
  name: 'Night',
  kit,
  layout,
  revision: 7,
  protocol,
  assets: {},
  preview: { poster: pin + '/poster.png' },
}
function provider(override = {}) {
  const routes = {
    '/.well-known/door-workshop.json': { protocol, origin, projects: '/v1/projects', formats: [kit.format] },
    [root]: scene,
    [pin]: scene,
    [pin + '/layout.json']: layout,
    ...override,
  }
  return async (url, options) => {
    const path = new URL(url).pathname
    assert.equal(new URL(url).origin, origin)
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    const headers = { 'access-control-allow-origin': '*' }
    if (path === pin + '/poster.png') {
      assert.equal(options.method, 'HEAD')
      return new Response(null, {
        headers: { ...headers, 'Content-Type': 'image/png', 'Content-Length': '120' },
      })
    }
    assert.equal(options.method, 'GET')
    return routes[path] instanceof Response ? routes[path] : Response.json(routes[path], { headers })
  }
}

test('a minimal independent read-only host passes without running any Door software', async () => {
  const checked = await checkWorkshop(origin + root, { rules: kit, media: true, request: provider() })
  assert.equal(checked.pinned, origin + pin)
  assert.equal(checked.cost, 18)
  assert.equal(checked.mediaChecked, 1)
})
test('the checker rejects drift, missing CORS, hostile media and an incompatible local kit', async () => {
  const check = (routes, rules = kit) =>
    checkWorkshop(origin + root, { rules, media: true, request: provider(routes) })
  await assert.rejects(check({ [pin]: { ...scene, name: 'Other' } }), /pinned/)
  await assert.rejects(check({ [root]: Response.json(scene) }), /CORS/)
  const redirect = { ...scene, preview: { video: 'https://elsewhere.example/movie.mp4' } }
  await assert.rejects(check({ [root]: redirect, [pin]: redirect }), /preview pinned/)
  await assert.rejects(check({}, { ...kit, kit: 'my-town' }), /match/)
})
