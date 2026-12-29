import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { client, launch } from './client.js'

const profile = { type: 'join', name: 'Traveler', color: '#ff5522' }
const pos = { type: 'position', world: 'https://arena.example/stadium/', x: 1.3, y: 1.6, z: -6 }
const send = (ws, payload) => ws.send(JSON.stringify(payload))
const next = async (ws) => JSON.parse((await once(ws, 'message'))[0])

async function start(t) {
  const app = await launch(t)
  const address = app.base.replace('http:', 'ws:') + '/v1/party'
  const sockets = []
  t.after(() => sockets.forEach((ws) => ws.terminate()))
  const open = async () => {
    const ws = new WebSocket(address, { origin: client })
    sockets.push(ws)
    await once(ws, 'open')
    return ws
  }
  return { address, open }
}

test(
  'two guests opt in to a room, share only public location fields, then leave',
  { timeout: 8000 },
  async (t) => {
    const { open } = await start(t)
    const a = await open(),
      b = await open()
    send(a, profile)
    const { code, id } = await next(a)
    assert.match(code, /^[\w-]{16}$/)
    const arrival = next(a)
    send(b, { ...profile, name: 'Kai', code })
    const second = await next(b)
    assert.equal(second.peers.length, 1)
    assert.equal(second.peers[0].id, id)
    assert.equal((await arrival).member.name, 'Kai')
    send(a, { ...pos, session: 'private', name: 'Spoof', inventory: ['badge'] })
    const { type, member } = await next(b)
    assert.equal(type, 'peer')
    assert.deepEqual(member, {
      id,
      name: profile.name,
      color: profile.color,
      world: pos.world,
      x: pos.x,
      y: pos.y,
      z: pos.z,
    })
    const departure = next(b)
    a.close()
    assert.deepEqual(await departure, { type: 'left', id })
    send(b, { ...pos, world: pos.world + '?private=1' })
    assert.equal((await once(b, 'close'))[0], 1008)
    const late = await open()
    send(late, { ...profile, code })
    assert.equal((await once(late, 'close'))[0], 1008)
  },
)

test(
  'a game cannot use the trusted party socket or pass a non-web destination',
  { timeout: 8000 },
  async (t) => {
    const { address, open } = await start(t)
    const game = new WebSocket(address, { origin: 'https://example.com' })
    const [error] = await once(game, 'error')
    assert.match(error.message, /403/)
    const a = await open()
    send(a, profile)
    await next(a)
    send(a, { ...pos, world: 'javascript:alert(1)' })
    assert.equal((await once(a, 'close'))[0], 1008)
  },
)
