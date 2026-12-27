import test from 'node:test'
import assert from 'node:assert/strict'
import { checkWorld } from '../tools/check-world.mjs'
const site = 'https://studio.example/'
const client = 'https://browser.example'
function request(cors = '*', headers = {}) {
  return async (url, options) => {
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    if (String(url) === site + '.well-known/door.json') {
      assert.equal(options.headers.Origin, client)
      return Response.json(
        { name: 'Example', protocol: 'doorway/2', runtime: 'play/', doors: [{ id: 'lobby' }] },
        { headers: { 'Access-Control-Allow-Origin': cors } },
      )
    }
    assert.equal(String(url), site + 'play/')
    return new Response('<html></html>', { headers: { 'Content-Type': 'text/html', ...headers } })
  }
}
test('game preflight checks CORS, entrance names and embedding without running the game', async () => {
  const ok = await checkWorld(site + '#lobby', client, request())
  assert.equal(ok.info.runtime, site + 'play/')
  assert.equal(ok.visit, client + '/#visit=' + encodeURIComponent(site + '#lobby'))
  await assert.rejects(checkWorld(site + '#unknown', client, request()), /No such entrance/)
  await assert.rejects(checkWorld(site, client, request('null')), /CORS/)
  await assert.rejects(checkWorld(site, client, request('*', { 'x-frame-options': 'SAMEORIGIN' })), /X-Frame/)
  await assert.rejects(
    checkWorld(site, client, request(client, { 'content-security-policy': "frame-ancestors 'none'" })),
    /frame-ancestors/,
  )
  await checkWorld(site, client, request('*', { 'content-security-policy': 'frame-ancestors ' + client }))
})
