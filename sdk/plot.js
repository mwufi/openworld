// Experimental layout exchange. The game supplies its own trusted kit.
// This checker only handles rectangular, solid pieces on a flat grid.
const id = (s) => typeof s === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(s)
const int = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max
const fields = (o, names) =>
  o &&
  typeof o === 'object' &&
  !Array.isArray(o) &&
  Object.keys(o).length === names.length &&
  names.every((n) => Object.hasOwn(o, n))
const fail = (code, path, message) => ({ ok: false, error: { code, path, message } })

export function checkPlot(kit, draft) {
  if (
    kit?.format !== 'door-plot/draft-1' ||
    !id(kit.plot) ||
    !id(kit.kit) ||
    !int(kit.revision, 0, Number.MAX_SAFE_INTEGER) ||
    !int(kit.columns, 1, 64) ||
    !int(kit.rows, 1, 64) ||
    !Number.isFinite(kit.meters) ||
    kit.meters <= 0 ||
    kit.meters > 100 ||
    !int(kit.budget, 1, 10000) ||
    !Array.isArray(kit.pieces) ||
    !int(kit.pieces.length, 1, 128) ||
    !Array.isArray(kit.reserved) ||
    kit.reserved.length > 4096
  )
    return fail('kit', 'kit', 'Use a valid kit with a grid of at most 64 by 64 cells.')
  if (
    kit.textures !== undefined &&
    (!Array.isArray(kit.textures) ||
      kit.textures.length > 8 ||
      new Set(kit.textures).size !== kit.textures.length ||
      !kit.textures.every((slot) => id(slot) && slot !== 'constructor' && slot.length <= 32))
  )
    return fail('textures', 'kit.textures', 'List up to eight distinct texture slots with lowercase names.')
  const { columns, rows, entry, exit } = kit
  const inside = (x, z) => int(x, 0, columns - 1) && int(z, 0, rows - 1)
  const cell = (x, z) => z * columns + x
  const reserved = new Set()
  for (const p of [entry, exit, ...kit.reserved]) {
    if (!Array.isArray(p) || p.length !== 2 || !inside(...p) || reserved.has(cell(...p)))
      return fail('kit', 'kit', 'Use distinct cells inside the plot for the entry, exit and reserved spaces.')
    reserved.add(cell(...p))
  }
  const pieces = new Map()
  for (const piece of kit.pieces) {
    if (
      !id(piece?.id) ||
      pieces.has(piece.id) ||
      !int(piece.width, 1, 64) ||
      !int(piece.depth, 1, 64) ||
      !int(piece.cost, 1, kit.budget)
    )
      return fail('kit', 'kit.pieces', 'Give each piece a unique ID, a footprint and a cost within budget.')
    pieces.set(piece.id, piece)
  }
  if (!fields(draft, ['format', 'plot', 'kit', 'base', 'items']) || draft.format !== kit.format)
    return fail('format', 'draft', 'Use only format, plot, kit, base and items from the example.')
  if (draft.plot !== kit.plot || draft.kit !== kit.kit)
    return fail('target', 'draft.plot', 'The plot or kit doesn’t match this game.')
  if (draft.base !== kit.revision)
    return fail('stale', 'draft.base', 'Reload revision ' + kit.revision + ' and review your changes again.')
  if (!Array.isArray(draft.items) || draft.items.length > columns * rows)
    return fail('items', 'items', 'Supply at most one piece per cell.')
  const occupied = new Set(),
    placements = []
  let cost = 0
  for (const [i, item] of draft.items.entries()) {
    const path = 'items[' + i + ']'
    if (!fields(item, ['piece', 'x', 'z', 'turn']))
      return fail('fields', path, 'Use only piece, x, z and turn.')
    const { piece, x, z, turn } = item
    const shape = pieces.get(piece)
    if (!shape) return fail('piece', path + '.piece', 'Choose a piece listed in the kit.')
    if (!int(turn, 0, 3)) return fail('turn', path + '.turn', 'Use 0, 1, 2 or 3 clockwise quarter turns.')
    const w = turn % 2 ? shape.depth : shape.width,
      d = turn % 2 ? shape.width : shape.depth
    if (!inside(x, z) || !inside(x + w - 1, z + d - 1))
      return fail('bounds', path, 'Keep the entire rotated piece on the plot.')
    cost += shape.cost
    if (cost > kit.budget)
      return fail('budget', path, 'The plot allows ' + kit.budget + ' points. This would cost ' + cost + '.')
    for (let a = x; a < x + w; a++)
      for (let b = z; b < z + d; b++) {
        const key = cell(a, b)
        if (reserved.has(key))
          return fail('reserved', path, 'Keep cell (' + a + ', ' + b + ') clear for the game.')
        if (occupied.has(key))
          return fail('overlap', path, 'Another piece already occupies (' + a + ', ' + b + ').')
        occupied.add(key)
      }
    // The anchor is the center of (0,0). Prefab pivots sit at ground level
    // under the center of their rotated footprint. Zero turn faces north.
    placements.push({ piece, x: (x + (w - 1) / 2) * kit.meters, z: (z + (d - 1) / 2) * kit.meters, turn })
  }
  const route = walk(cell(...entry), cell(...exit), columns, rows, occupied)
  if (!route)
    return fail(
      'blocked',
      'items',
      'Leave a walkable path from (' + entry.join(', ') + ') to (' + exit.join(', ') + ').',
    )
  return { ok: true, cost, route, placements }
}

// Cardinal movement only. A pair of touching corners is not a passage.
function walk(start, end, cols, rows, occupied) {
  const queue = [start],
    previous = new Map([[start, null]])
  for (let i = 0; i < queue.length; i++) {
    const here = queue[i]
    if (here === end) {
      const path = []
      for (let j = end; j !== null; j = previous.get(j)) path.push([j % cols, Math.floor(j / cols)])
      return path.reverse()
    }
    const x = here % cols
    for (const next of [here - cols, x < cols - 1 ? here + 1 : -1, x > 0 ? here - 1 : -1, here + cols]) {
      if (next < 0 || next >= cols * rows || occupied.has(next) || previous.has(next)) continue
      previous.set(next, here)
      queue.push(next)
    }
  }
  return null
}

export function unrealRows(placements) {
  return placements.map(({ piece, x, z, turn }, i) => ({
    Name: 'piece_' + i,
    Piece: piece,
    X: -z * 100 || 0,
    Y: x * 100,
    Z: 0,
    Yaw: turn * 90,
  }))
}
