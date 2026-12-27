import { el, icon, button } from './icons.js'
import { gameInfo, gameIcon } from './game-info.js'
import './keepsakes.css'

export function keepsakes(player, worlds, current, review) {
  const view = document.createDocumentFragment()
  const items = player.bag
  if (current) {
    const game = gameInfo(worlds, current.origin, [current])
    const shared = player.permitted(current.origin).includes('inventory')
    const canShare = shared || current.permissions.includes('inventory')
    const access = canShare ? button('', review, 'game-row playing') : el('div', 'game-row playing')
    const info = el('div', 'game-copy')
    info.append(el('b', '', game.name))
    if (game.showHost) info.append(el('code', '', game.host))
    info.append(
      el(
        'small',
        '',
        shared ? 'Can see keepsakes from every game.' : 'Keepsakes from other games are private.',
      ),
    )
    access.append(gameIcon(game), info)
    if (canShare) {
      info.append(el('span', 'manage', 'Review sharing'))
      access.append(icon('forward'))
    }
    view.append(access)
  }
  if (!items.length) {
    view.append(
      el('h2', '', 'Find your first keepsake'),
      el(
        'p',
        '',
        'Pick up the sun star in Sky Garden, try blueprint mode on Azure Coast or finish a race in Neon Rally.',
      ),
    )
    return view
  }
  const list = el('ul', 'keepsakes')
  // Account inventory and local items can have the same ID in different games.
  const synced = new Set(player.items?.map((item) => item.world + '#' + item.id))
  for (const item of [...items].reverse()) {
    const game = gameInfo(worlds, item.world, player.data.history)
    const entry = el('li')
    entry.title = item.world
    const badge = el('span', 'keepsake')
    badge.dataset.kind = item.icon
    badge.append(icon(item.icon))
    const info = el('div', 'game-copy')
    info.append(el('b', '', item.name))
    const source = game.name + (game.showHost ? ' · ' + game.host : '')
    info.append(el('small', '', source + (item.verified ? ' · Verified by issuer' : '')))
    const stored = synced.has(item.world + '#' + item.id)
    entry.append(badge, info, el('small', 'storage', stored ? 'In account' : 'This browser'))
    list.append(entry)
  }
  view.append(el('h2', '', 'Your collection'), list)
  return view
}
