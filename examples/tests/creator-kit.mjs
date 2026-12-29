import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { offlineFile } from '../../tests/web.mjs'
import { parseManifest } from '../../browser/manifest.js'

const files = unzipSync(await readFile('dist/Door-creator-kit.zip'))
const json = (name) => JSON.parse(strFromU8(files[name]))

test('the creator kit contains the current SDK, editable starter files, notices and no Workshop credentials', async () => {
  for (const [name, data] of Object.entries(files)) {
    assert.ok(!name.startsWith('/') && !name.includes('..') && !name.includes('.door-'))
    assert.doesNotMatch(Buffer.from(data).toString('latin1'), /dw[oci]_[\w-]{43}/, name)
  }
  for (const [file, source] of [
    ['door.tgz', 'dist/workshop/editor/door.tgz'],
    ['Door-Workshop.html', 'dist/Door-Workshop.html'],
    ['Pier/Door-LICENSE.txt', 'sdk/LICENSE'],
    ['Market/Door-LICENSE.txt', 'sdk/LICENSE'],
    ['Pier/sdk/door.js', 'sdk/door.js'],
    ['Market/door/sdk/door.js', 'sdk/door.js'],
    ['Market/door/sdk/three.d.ts', 'sdk/three.d.ts'],
    ['neon-heights.json', 'examples/market/neon-heights.json'],
  ])
    assert.deepEqual(Buffer.from(files[file]), await readFile(source), file)
  const pier = parseManifest(json('Pier/.well-known/door.json'), 'http://localhost:8086/')
  assert.equal(pier.entrance, 'pier')
  assert.equal(json('Market/Unreal.json').length, json('Market/District.json').layout.items.length)
})

test(
  'the downloaded editor and Neon Heights play offline in separate browsers',
  { timeout: 60000 },
  async (t) => {
    const errors = [],
      requests = []
    const open = (name) => offlineFile(t, errors, requests, 640, 520, name, Buffer.from(files[name]))
    const editor = await open('Door-Workshop.html')
    for (const name of ['Layouts', 'Neon Heights'])
      await editor.getByRole('button', { name, exact: true }).click()
    const sample = json('neon-heights.json')
    const pending = editor.waitForEvent('download')
    await editor.getByRole('button', { name: 'Save layout' }).click()
    assert.deepEqual(JSON.parse(await readFile(await (await pending).path(), 'utf8')), sample)
    const game = await open('Play-Neon-Heights.html')
    await game.locator('#hud').waitFor()
    const district = JSON.parse(await game.locator('#district').textContent())
    assert.deepEqual(district, { name: sample.name, kit: sample.kit, layout: sample.layout })
    await game.keyboard.down('w')
    await game.locator('#score').filter({ hasText: '3/3 gems' }).waitFor()
    await game.keyboard.up('w')
    assert.deepEqual(errors, [])
    assert.deepEqual(requests, [])
  },
)
