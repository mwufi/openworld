import { el, icon } from './icons.js'

// Only the browser's own game directory can supply artwork. Never fetch an
// icon or contact a previously visited game just to display a permission.
export function gameInfo(worlds, origin, recent = []) {
  const known = worlds.find((game) => new URL(game.href).origin === origin)
  const visit = recent.find((game) => game?.origin === origin && game.name)
  const host = new URL(origin).host
  return {
    origin,
    host,
    name: known?.name || visit?.name || host,
    art: known?.icon,
    showHost: !known && !!visit?.name && visit.name !== host,
  }
}

export function gameIcon(game) {
  const mark = el('span', 'game-icon')
  mark.setAttribute('aria-hidden', 'true')
  if (['moon', 'wave', 'flag'].includes(game.art)) mark.dataset.scene = game.art
  else mark.append(icon('globe'))
  return mark
}

export function gameHeading(game, title) {
  const header = el('div', 'game-heading')
  const text = el('div', 'game-copy')
  text.append(el('b', '', title), el('code', '', game.origin))
  header.append(gameIcon(game), text)
  return header
}
