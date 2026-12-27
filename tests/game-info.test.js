import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gameInfo } from '../browser/game-info.js'

const games = [{ name: 'Neon Rally', href: 'https://rally.example/', icon: 'flag' }]

test('account and keepsake names come from the local directory on an exact origin match', () => {
  const origin = 'https://rally.example'
  const game = gameInfo(games, origin, [{ origin, name: 'Anything else' }])
  assert.equal(game.name, 'Neon Rally')
  assert.equal(game.art, 'flag')
  assert.equal(game.origin, origin)
})

test('unlisted games cannot borrow trusted artwork or hide their host behind a name', () => {
  for (const origin of [
    'https://rally.example:9000',
    'https://rally.example.other',
    'https://unknown.example',
  ]) {
    const game = gameInfo(games, origin, [{ origin, name: 'Neon Rally', icon: 'flag' }])
    assert.equal(game.art, undefined)
    assert.ok(game.showHost)
    assert.equal(game.host, new URL(origin).host)
    assert.equal(gameInfo(games, origin).name, game.host)
  }
})
