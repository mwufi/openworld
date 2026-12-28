import { isDeepStrictEqual as same } from 'node:util'
import { fail, textures, validateScene } from './validation.js'

const conflict = (message, path) => fail(409, 'conflict', message, path)
const key = (p) => [p.x, p.z, p.piece, p.turn].join('/')

// A piece has no permanent ID. A move is a removal plus an addition. Treat
// two removals of the same original as a conflict so two moves can't clone it.
function edits(before, after, kit) {
  const a = new Map(before.map((p) => [key(p), p]))
  const b = new Map(after.map((p) => [key(p), p]))
  const removed = new Set([...a.keys()].filter((id) => !b.has(id)))
  const added = after.filter((p) => !a.has(key(p)))
  const shapes = new Map(kit.pieces.map((p) => [p.id, p]))
  const cells = new Set()
  for (const p of [...Array.from(removed, (id) => a.get(id)), ...added]) {
    const { width, depth } = shapes.get(p.piece)
    const w = p.turn % 2 ? depth : width,
      d = p.turn % 2 ? width : depth
    for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) cells.add(p.x + x + ', ' + (p.z + z))
  }
  return { removed, added, cells }
}

export function merge(before, live, draft) {
  const { kit } = live
  const current = live.layout.items
  let items = current
  if (!same(current, draft.layout.items)) {
    const ours = edits(before.layout.items, current, kit)
    const theirs = edits(before.layout.items, draft.layout.items, kit)
    for (const cell of theirs.cells)
      if (ours.cells.has(cell))
        conflict(
          'Both edits touch tile (' + cell + '). Review the current layout and submit a new proposal.',
          'layout.items',
        )
    if (theirs.cells.size) items = current.filter((p) => !theirs.removed.has(key(p))).concat(theirs.added)
  }
  const layout = { ...live.layout, items }
  const assets = { ...live.assets }
  for (const name of kit.textures || []) {
    const a = before.assets[name],
      b = live.assets[name],
      c = draft.assets[name]
    if (same(a, c) || same(b, c)) continue
    if (!same(a, b))
      conflict(
        'Both edits change ' + name + '. Choose which artwork to keep in a new proposal.',
        'assets.' + name,
      )
    if (c) assets[name] = c
    else delete assets[name]
  }
  if (same(items, current) && same(assets, live.assets))
    fail(409, 'unchanged', 'These changes are already live.')
  // Two valid changes can overspend the budget or close the only route together.
  validateScene(kit, layout)
  return { layout, assets: textures(kit, {}, assets) }
}
