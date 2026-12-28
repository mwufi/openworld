// Read a local copy of the cited docs, never a live API or a user account.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const json = (file) => JSON.parse(readFileSync(new URL('../docs/platform/' + file, import.meta.url)))
const { snapshot, requirements, legend } = json('requirements.json')
const cloud = json('cloud.json')

export function inventory(spec) {
  const operations = Object.values(spec.paths).flatMap((path) =>
    Object.entries(path).filter(([key]) => /^(get|post|put|patch|delete|head|options|trace)$/.test(key)),
  )
  const tally = (select) => {
    const counts = new Map()
    for (const [method, operation] of operations) {
      const value = select(operation, method)
      assert.equal(typeof value, 'string')
      counts.set(value, (counts.get(value) || 0) + 1)
    }
    return Object.fromEntries(counts)
  }
  return {
    source: 'reference/cloud/openapi.json',
    version: spec.openapi,
    paths: Object.keys(spec.paths).length,
    operations: operations.length,
    methods: tally((_, method) => method),
    deprecated: operations.filter(([, op]) => op.deprecated === true).length,
    stability: tally((op) => op['x-roblox-stability'] ?? 'UNSPECIFIED'),
    features: tally((op) => op['x-roblox-primary-feature']),
  }
}

export function checkStudy(sourceRepo) {
  assert.match(snapshot.roblox, /^[a-f0-9]{40}$/)
  assert.match(snapshot.door, /^[a-f0-9]{40}$/)
  const files = new Map()
  const ids = new Set()
  let citations = 0
  const source = (file) =>
    execFileSync('git', ['-C', sourceRepo, 'show', snapshot.roblox + ':content/en-us/' + file], {
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    })
  for (const item of requirements) {
    assert.match(item.id, /^[a-z]+(-[a-z]+)*$/)
    assert.ok(!ids.has(item.id), 'Duplicate ' + item.id)
    ids.add(item.id)
    for (const key of ['title', 'area', 'roblox', 'requirement', 'test']) assert.ok(item[key].trim(), item.id)
    for (const key of Object.keys(legend)) assert.ok(Object.hasOwn(legend[key], item[key]), item.id)
    if (item.status !== 'Proposed') assert.ok(item.implementation.length, item.id)
    assert.ok(item.sources.length, item.id)
    for (const { file, from, to } of item.sources) {
      assert.match(file, /^[\w/-]+\.(md|yaml)$/)
      assert.ok(Number.isInteger(from) && Number.isInteger(to) && from > 0 && to >= from, file)
      if (!files.has(file)) files.set(file, sourceRepo ? source(file).trimEnd().split('\n') : null)
      const lines = files.get(file)
      if (lines) {
        assert.ok(
          to <= lines.length &&
            lines
              .slice(from - 1, to)
              .join('')
              .trim(),
          file + ' ' + from + '-' + to,
        )
      }
      citations++
    }
  }
  for (const counts of [cloud.methods, cloud.features, cloud.stability])
    assert.equal(
      Object.values(counts).reduce((a, b) => a + b, 0),
      cloud.operations,
    )
  if (sourceRepo) assert.deepEqual(inventory(JSON.parse(source(cloud.source))), cloud)
  return { requirements: ids.size, citations, files: files.size, operations: cloud.operations }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(checkStudy(process.argv[2]))
  console.log(
    process.argv[2]
      ? 'Checked line ranges and API counts against the pinned commit.'
      : 'Checked structure only. Pass a local Roblox/creator-docs checkout to verify sources and counts.',
  )
}
