// A portable history contains only published source and restore references.
// NDJSON keeps old releases stable in a text diff and avoids unpacking archives.
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { fail, label, only, textures, validateScene } from './validation.js'
export const format = 'door-history/1'
export const historyType = 'application/x-ndjson'
export const historyLimit = 48 * 1024 * 1024
const recordLimit = 384 * 1024
const validNumber = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 2000000000
const invalid = (message) => fail(422, 'history', message)
const oversized = () => fail(413, 'history', 'Use at most 384 KiB per line and 48 MiB per history.')

export function exportHistory(repo, id, key) {
  const { name, head } = repo.owner(id, key)
  const releases = repo.all('SELECT revision,source FROM revisions WHERE project=? ORDER BY revision', id)
  const header = { protocol: format, id, name, first: releases[0].revision, head }
  // Capture the revision list before yielding. New approvals can’t change this export.
  function* records() {
    const hash = createHash('sha256')
    const line = (value) => {
      const data = JSON.stringify(value) + '\n'
      hash.update(data)
      return data
    }
    yield line(header)
    for (const { revision, source } of releases) {
      yield line({ ...repo.read(id, revision), restoredFrom: source })
    }
    yield JSON.stringify({ sha256: hash.digest('hex') }) + '\n'
  }
  return { head, records: records() }
}

// Validate each line before buffering a compact row. Never keep a SQLite
// transaction open while waiting for the uploader or reading large bodies.
async function* lines(stream) {
  let chunks = [],
    length = 0,
    bytes = 0
  for await (let chunk of stream) {
    if ((bytes += chunk.length) > historyLimit) oversized()
    while (chunk.length) {
      const end = chunk.indexOf(10)
      const part = end < 0 ? chunk : chunk.subarray(0, end)
      if ((length += part.length) > recordLimit) oversized()
      chunks.push(part)
      if (end < 0) break
      const line = Buffer.concat(chunks, length)
      yield line.at(-1) === 13 ? line.subarray(0, -1) : line
      chunks = []
      length = 0
      chunk = chunk.subarray(end + 1)
    }
  }
  if (length) yield Buffer.concat(chunks, length)
}

export async function parseHistory(stream, maxRevisions = 128) {
  let header,
    kit,
    complete = false
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const rows = []
  const hash = createHash('sha256')
  for await (const line of lines(stream)) {
    if (complete) invalid('Unexpected data after the history checksum.')
    let value
    try {
      value = JSON.parse(decoder.decode(line))
    } catch {
      invalid('This history has an incomplete or invalid JSON line.')
    }
    if (header && header.first + rows.length > header.head) {
      only(value, ['sha256'])
      if (value.sha256 !== hash.digest('hex')) invalid('History checksum mismatch. Download a fresh copy.')
      complete = true
      continue
    }
    hash.update(line).update('\n')
    if (!header) {
      only(value, ['protocol', 'id', 'name', 'first', 'head'])
      const { protocol, id, name, first, head } = value
      if (
        protocol !== format ||
        typeof id !== 'string' ||
        !/^[\w-]{16}$/.test(id) ||
        !validNumber(first) ||
        !validNumber(head) ||
        head < first ||
        head - first >= maxRevisions
      )
        invalid('Use a Door history within the provider’s release limit.')
      if (label(name, 'name', 56) !== name) invalid('Check the project name.')
      header = value
      continue
    }
    only(value, [
      'protocol',
      'id',
      'name',
      'revision',
      'kit',
      'layout',
      'assets',
      'published',
      'restoredFrom',
    ])
    const { revision, layout, assets, published, restoredFrom: source } = value
    if (
      value.protocol !== 'door-workshop/1' ||
      value.id !== header.id ||
      value.name !== header.name ||
      revision !== header.first + rows.length ||
      value.kit?.revision !== revision ||
      !Number.isSafeInteger(published) ||
      published < 0 ||
      published > 253402300799999
    )
      invalid('Expected consecutive releases of the same project.')
    validateScene(value.kit, layout)
    kit ??= value.kit
    if (!isDeepStrictEqual({ ...kit, revision }, value.kit)) invalid('All releases must use the same kit.')
    const art = textures(kit, {}, assets)
    if (!isDeepStrictEqual(art, assets)) invalid('Use complete texture snapshots.')
    if (source !== null) {
      const original = validNumber(source) && rows[source - header.first]
      if (
        !original ||
        !isDeepStrictEqual({ ...JSON.parse(original.layout), base: revision }, layout) ||
        !isDeepStrictEqual(JSON.parse(original.assets), art)
      )
        invalid('A restored version must match an earlier release.')
    }
    rows.push({
      revision,
      source,
      created: published,
      note: source === null ? 'Imported version ' + revision : 'Restore version ' + source,
      layout: JSON.stringify(layout),
      assets: JSON.stringify(art),
    })
  }
  if (!complete) invalid('History ended early. Download a complete copy.')
  return { name: header.name, kit, rows }
}
