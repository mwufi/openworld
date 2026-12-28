import test from 'node:test'
import assert from 'node:assert/strict'
import { doorURL, publicEntrance } from '../sdk/links.js'
import { Player } from '../browser/player.js'

test('a direct web door preserves the destination, and a viewer link uses only its public entrance', () => {
  const game = 'https://sky.example/wing/'
  const guest = game + '?session=PRIVATE#east'
  assert.equal(doorURL(guest), guest)
  assert.equal(doorURL(game + '?foo=2#room/7'), game + '?foo=2#room/7')
  assert.equal(publicEntrance(guest), game + '#east')
  assert.equal(
    doorURL(guest, 'https://door.example'),
    'https://door.example/#visit=' + encodeURIComponent(game + '#east'),
  )
  assert.equal(
    doorURL(game + '.well-known/door.json#east', 'https://door.example/'),
    doorURL(guest, 'https://door.example'),
  )
  for (const value of [
    'javascript:alert(1)',
    'http://game.example',
    'https://u:p@example.com',
    '/relative',
  ]) {
    assert.throws(() => doorURL(value))
    assert.throws(() => doorURL(game, value))
  }
  for (const viewer of ['https://door.example/x', 'https://sky.example/', 'https://door.example/#admin'])
    assert.throws(() => doorURL(game, viewer))
  assert.throws(() => doorURL('http://localhost:8083/', 'https://public.example'))
  assert.throws(() => doorURL(game + '#room/1', 'https://door.example'))
})

test('private launch parameters stay out of recent games and synced bookmarks', () => {
  const p = new Player()
  const origin = 'https://sky.example'
  const peer = { name: 'Sky', origin }
  for (const params of ['room=1', 'room=2']) p.visit(peer, origin + '/?' + params + '#park')
  p.bookmark(peer, origin + '/?login=secret#park')
  for (const list of [p.data.stars, p.data.history])
    assert.deepEqual(
      list.map((i) => i.href),
      [origin + '/#park'],
    )
  p.bookmark(peer, origin + '/#park')
  assert.equal(p.data.stars.length, 0)
})
