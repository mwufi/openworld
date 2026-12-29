import test from 'node:test'
import assert from 'node:assert/strict'
import { createDoor } from '../sdk/door.js'

function connect(t, start = (api) => api.ready({ engine: 'Demo' })) {
  const parent = {}
  let onmessage
  globalThis.window = {
    parent,
    addEventListener(_, fn) {
      onmessage = fn
    },
    removeEventListener() {},
  }
  globalThis.document = { referrer: 'https://door.example/' }
  t.after(() => {
    delete globalThis.window
    delete globalThis.document
  })
  const api = createDoor()
  start(api)
  const messages = []
  const port = { postMessage: (m) => messages.push(structuredClone(m)) }
  const hello = {
    origin: 'https://door.example',
    source: parent,
    data: { type: 'connect', protocol: 'doorway/2' },
    ports: [port],
  }
  onmessage({ ...hello, origin: 'https://wrong.example' })
  onmessage({ ...hello, source: {} })
  assert.equal(messages.length, 0)
  onmessage(hello)
  return { api, messages, send: (type, visit, args) => port.onmessage({ data: { type, visit, ...args } }) }
}
const pose = { x: 0, y: 1.6, z: 4, yaw: 0, pitch: 0, fov: 62 }
const arch = { id: 'door', x: 0, y: 0, z: 0, yaw: 0 }

test('the viewer receives an early startup error as soon as it connects', (t) => {
  const { messages } = connect(t, (api) => {
    api.addDoor(arch)
    api.fail()
  })
  assert.deepEqual(messages, [{ type: 'error' }])
})

test('a game can still report a failure after announcing its engine', (t) => {
  const { api, messages } = connect(t)
  assert.equal(messages[0].type, 'ready')
  api.fail()
  api.ready()
  assert.deepEqual(messages.at(-1), { type: 'error' })
})

test('walking away from behind an arch is not a crossing', (t) => {
  const { api, messages, send } = connect(t)
  send('activate', 1, { doors: [arch], pose: { ...pose } })
  send('doors', 1, { doors: [arch], open: ['door'], views: [] })
  api.present({ ...pose, x: 3, z: -0.3 })
  api.present({ ...pose, x: 1, z: -0.3 })
  api.present({ ...pose, x: 0, z: -0.5 })
  assert.ok(messages.every((m) => m.type !== 'cross'))
  api.present({ ...pose, z: 0.1 })
  api.present({ ...pose, z: -0.1 })
  assert.equal(messages.at(-1).type, 'cross')
})

test('a preview cannot move, save or cross, and a closed door blocks an active crossing', async (t) => {
  const { api, messages, send } = connect(t)
  send('preview', 1, { pose: { ...pose } })
  assert.ok(api.visible && !api.active)
  await assert.rejects(api.save({}), /Enter/)
  api.present({ ...pose, z: -0.5 })
  assert.equal(messages.at(-1).type, 'frame')
  send('activate', 2, { doors: [arch], pose: { ...pose } })
  send('input', 2, { ...pose, forward: 0, side: 0, lift: 0, paused: true })
  assert.equal(api.paused, true)
  send('input', 2, { ...pose, forward: 1, side: 0, lift: 0 })
  assert.equal(api.paused, false)
  send('preview', 1, { pose })
  assert.ok(api.active)
  api.present({ ...pose, z: -0.1 })
  assert.ok(api.pose.z > 0)
  send('doors', 2, { doors: [arch], open: ['door'] })
  api.present({ ...pose, z: -0.15 })
  api.present({ ...pose, z: -0.26 })
  assert.equal(messages.filter((m) => m.type === 'cross').length, 1)
  assert.equal(messages.at(-1).door, 'door')
  send('suspend', 3, {})
  assert.ok(!api.active && !api.visible)
})

test('the SDK cancels outstanding operations on handoff and clears the old identity', async (t) => {
  const { api, messages, send } = connect(t)
  send('activate', 1, { pose, player: { name: 'Jae' } })
  const save = api.save({ level: 2 })
  const { method, id, args } = messages.at(-1)
  assert.equal(method, 'save')
  assert.deepEqual(args.data, { level: 2 })
  send('response', 1, { id, value: { version: 1 } })
  assert.deepEqual(await save, { version: 1 })
  for (const code of ['permission', undefined]) {
    const refused = api.ticket()
    send('response', 1, { id: messages.at(-1).id, error: 'Not now.', code })
    await assert.rejects(refused, (error) => error.message === 'Not now.' && error.code === code)
  }
  const ticket = api.ticket()
  send('suspend', 2, {})
  await assert.rejects(ticket, /Visit ended/)
  assert.equal(api.player, null)
})

test('preview bounds are optional, validated and reset on activation', (t) => {
  const { api, send } = connect(t)
  const bounds = [0.1, 0.2, 0.8, 0.9]
  send('preview', 1, { pose, bounds })
  assert.deepEqual(api.bounds, bounds)
  send('preview', 1, { pose, bounds: [0, 0.2, 0, 2] })
  assert.equal(api.bounds, null)
  send('preview', 1, { pose, bounds })
  send('activate', 2, { pose })
  assert.equal(api.bounds, null)
})

test('a door can be crossed without cutting a hole for a missing preview', (t) => {
  const { api, send } = connect(t)
  send('activate', 1, { doors: [arch], pose })
  send('doors', 1, { doors: [arch], open: ['door'] })
  assert.equal(api.open('door'), true)
  assert.equal(api.hasView('door'), false)
  send('doors', 1, { doors: [arch], open: ['door'], views: ['door'] })
  assert.equal(api.hasView('door'), true)
  send('suspend', 2, {})
  assert.equal(api.hasView('door'), false)
  send('preview', 3, { pose })
  assert.equal(api.hasView('door'), false)
})

test('only an active player can see a temporary action label', (t) => {
  const { api, messages, send } = connect(t)
  send('preview', 1, { pose })
  api.present(pose, '', 'Ride lift')
  assert.equal(messages.at(-1).action, undefined)
  send('activate', 2, { pose })
  api.present(pose, '', 'Ride lift')
  assert.equal(messages.at(-1).action, 'Ride lift')
  api.present(pose)
  assert.equal(messages.at(-1).action, undefined)
})
