import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { once } from 'node:events'
import { createWorld, starterManifest } from '../tools/create-world.mjs'
import { checkWorld } from '../tools/check-world.mjs'

test('the generated site runs outside the checkout with no npm packages', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'door-starter-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const directory = join(root, 'game')
  const client = 'http://localhost:8180'
  const sample = starterManifest('http://localhost:8183/')
  sample.name = 'An independent game'
  createWorld(directory, sample, client)
  assert.throws(() => createWorld(directory, sample, client), { code: 'EEXIST' })
  const { server } = await import(pathToFileURL(join(directory, 'serve.mjs')))
  const game = server().listen(0, '127.0.0.1')
  await once(game, 'listening')
  t.after(() => game.close())
  const base = 'http://127.0.0.1:' + game.address().port + '/'
  const { info } = await checkWorld(base + '#pier', client)
  assert.equal(info.name, sample.name)
  assert.equal(info.entrance, 'pier')
  assert.equal(info.doors[1].href, 'http://localhost:8183/#start')
  for (const guide of ['docs/start/index.html', 'PROTOCOL.md', 'docs/llms.txt']) {
    const source = readFileSync(guide, 'utf8')
    const adapter = source.match(/import \{ createDoor \} from ['"]([^'"]+)['"]/)?.[1]
    assert.equal(new URL(adapter, info.runtime).href, base + 'sdk/door.js', guide)
  }
  for (const path of ['', 'play/', 'play/main.js', 'play/draw.js', 'sdk/door.js', 'sdk/geometry.js']) {
    const response = await fetch(base + path)
    assert.equal(response.status, 200)
    const text = await response.text()
    if (path === 'play/main.js') assert.ok(text.includes(client + '/#visit='))
    if (path.startsWith('sdk/'))
      assert.equal(text, readFileSync(new URL('../' + path, import.meta.url), 'utf8'))
  }
  assert.equal((await fetch(base + 'serve.mjs')).status, 404)
  assert.equal((await (await fetch(base + 'Door-LICENSE.txt')).text()), readFileSync('sdk/LICENSE', 'utf8'))
})
