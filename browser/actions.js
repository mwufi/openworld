import { isID, short } from './manifest.js'

// A game names what its player can do. The viewer owns the devices, so it
// decides which buttons and keys a game may ask for.
export const maxActions = 8
const binds = new Map([
  ['primary', 'Click'],
  ['secondary', 'Right click'],
  ['ArrowUp', '↑'],
  ['ArrowDown', '↓'],
  ['ArrowLeft', '←'],
  ['ArrowRight', '→'],
  ['Space', 'Space'],
  ...'CEFGQRXZ'.split('').map((k) => ['Key' + k, k]),
  ...'123456789'.split('').map((k) => ['Digit' + k, k]),
])
export const keyName = (bind) => binds.get(bind)

// Returns null for a game that never asked. Drops what this viewer can't do
// and keeps the rest, so a newer request still works here.
export function parseControls(raw, canLock = true) {
  if (!raw || typeof raw !== 'object') return null
  const pointer = raw.pointer === 'cursor' || (raw.pointer === 'lock' && canLock) ? raw.pointer : 'drag'
  const actions = []
  for (const a of Array.isArray(raw.actions) ? raw.actions.slice(0, 64) : []) {
    if (actions.length === maxActions) break
    if (!isID(a?.id) || !binds.has(a.bind)) continue
    if (actions.some((b) => b.id === a.id || b.bind === a.bind)) continue
    try {
      actions.push({ id: a.id, label: short(a.label ?? a.id, 18), bind: a.bind })
    } catch {
      // Skip a label we can't show.
    }
  }
  return { pointer, actions }
}
export const granted = ({ pointer, actions }) => ({ pointer, actions: actions.map((a) => a.id) })
