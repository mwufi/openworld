import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { destination, validExit, validPose } from '../coast/src/link.js'
import { spawn } from '../coast/src/portal.js'

test('the URL can include a path and parameters on another HTTPS or local origin', () => {
  const origin = 'https://coast.example'
  const url = 'https://world.example/game/?name=a%20b#door'
  assert.equal(destination(url, origin).href, url)
  assert.equal(destination('http://localhost:9111', origin).port, '9111')
  for (const bad of [
    'javascript:alert(1)',
    'file:///foo',
    '//bad.example',
    origin + '/same',
    'http://plain.example',
    'https://u:p@example.org',
  ]) {
    assert.throws(() => destination(bad, origin))
  }
})

test('accept finite camera poses and return only at ground level in the opening', () => {
  const p = { ...spawn(), z: 0.1 }
  assert.ok(validExit(p))
  for (const change of [
    { x: 2 },
    { z: -0.1 },
    { y: 12 },
    { z: 3 },
    { y: NaN },
    { pitch: Infinity },
    { fov: -10 },
  ]) {
    assert.ok(!validExit({ ...p, ...change }))
  }
  assert.ok(!validPose(null))
})

test('guest adapter binds to its parent, ignores stale visits and returns once', () => {
  let onmessage
  const parent = {},
    window = { parent, addEventListener: (_, fn) => (onmessage = fn) }
  const messages = []
  const port = { postMessage: (data) => messages.push(data) }
  const script = readFileSync(new URL('../garden/web/doorway.js', import.meta.url), 'utf8')
  const game = runInNewContext(script + '\njoinDoorway()', {
    window,
    document: { referrer: 'https://coast.example/' },
    URL,
  })
  const hello = {
    data: { type: 'connect', protocol: 'doorway/1' },
    source: parent,
    origin: 'https://coast.example',
    ports: [port],
  }
  onmessage({ ...hello, source: {} })
  onmessage({ ...hello, origin: 'https://wrong.example' })
  assert.equal(port.onmessage, undefined)
  onmessage(hello)
  const send = (type, visit, more) => port.onmessage({ data: { type, visit, ...more } })
  const render = () => game.present({ name: 'B', engine: 'Demo', action: 'Play' }, game.pose, game.star)
  render()
  assert.equal(messages[0].type, 'ready')
  send('preview', 1, { pose: spawn() })
  render()
  assert.equal(messages[1].inside, false)
  send('enter', 2, { pose: { ...spawn(), z: -0.15 } })
  send('preview', 1, { pose: spawn() })
  assert.equal(game.inside, true)
  send('input', 2, { side: 0, forward: 1, lift: 0, pitch: 0, yaw: 1, fov: 62, action: true })
  assert.ok(game.action)
  game.pose.z = 0.02
  game.star = true
  render()
  render()
  assert.equal(messages.filter((m) => m.type === 'exit').length, 1)
  assert.equal(messages[2].star, true)
  send('reset', 3)
  assert.equal(game.star, false)
  send('enter', 4, { pose: { ...spawn(), x: 15 } })
  render()
  assert.equal(messages.at(-1).type, 'error')
})
