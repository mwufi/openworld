import assert from 'node:assert/strict'
import test from 'node:test'
import { checkStudy, inventory } from '../tools/check-study.mjs'

test('each platform requirement has a unique ID, sources, owner, adoption phase and test', () => {
  const result = checkStudy()
  assert.ok(result.citations >= result.requirements && result.requirements > 0)
})

test('the API inventory counts method and path pairs once, including missing stability labels', () => {
  const operation = { 'x-roblox-primary-feature': 'Places', tags: ['Places', 'Creator Store'] }
  const stats = inventory({
    paths: {
      '/games': {
        parameters: [],
        get: operation,
        post: { ...operation, 'x-roblox-stability': 'BETA', deprecated: true },
      },
    },
  })
  assert.equal(stats.paths, 1)
  assert.equal(stats.operations, 2)
  assert.deepEqual(stats.features, { Places: 2 })
  assert.deepEqual(stats.stability, { UNSPECIFIED: 1, BETA: 1 })
  assert.equal(stats.deprecated, 1)
})
