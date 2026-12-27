import { test } from 'node:test'
import assert from 'node:assert/strict'
import { choices, confirmation, summary } from '../browser/access.js'

test('guest sharing shows only local choices requested by the game', () => {
  const permissions = ['scores', 'inventory', 'profile', 'other', 'saves', 'identity', 'profile']
  assert.deepEqual(choices(permissions, [], false), ['profile', 'inventory'])
  assert.deepEqual(choices(['identity'], [], false), [])
  assert.deepEqual(choices(permissions, ['souvenirs'], true), [
    'identity',
    'profile',
    'saves',
    'souvenirs',
    'inventory',
    'scores',
  ])
})

test('a game can stop requesting a permission but the player can still turn it off', () => {
  assert.deepEqual(choices([], ['inventory'], false), ['inventory'])
  assert.deepEqual(choices(['profile'], ['identity'], true), ['identity', 'profile'])
})

test('sharing summaries distinguish a game’s own rewards, the full collection and sign-in alone', () => {
  assert.equal(summary([]), 'No permissions granted')
  assert.equal(summary(['identity']), 'Player ID only')
  assert.equal(summary(['souvenirs']), 'Keepsakes')
  assert.equal(summary(['inventory']), 'All keepsakes')
  assert.equal(
    summary(['profile', 'identity', 'saves', 'inventory', 'souvenirs']),
    'Sign-in, profile, cloud saves, and all keepsakes',
  )
  assert.equal(confirmation('Azure Coast', ['profile']), 'Azure Coast can now see your name and color')
  assert.equal(confirmation('Sky Garden', []), 'Stopped sharing with Sky Garden')
})
