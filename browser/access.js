import { el } from './icons.js'

const listFormat = new Intl.ListFormat('en')

// Keep summaries short enough for the game list. The review page spells
// out the difference between keeping this game's rewards and reading all of them.
export function summary(scopes) {
  const shared = []
  const has = (s) => scopes.includes(s)
  if (has('identity')) shared.push('sign-in')
  if (has('profile')) shared.push('profile')
  if (has('saves')) shared.push('cloud saves')
  if (has('souvenirs') || has('inventory')) shared.push(has('inventory') ? 'all keepsakes' : 'keepsakes')
  if (has('scores')) shared.push('scores')
  if (!shared.length) return 'No permissions granted'
  if (shared.length === 1 && has('identity')) return 'Player ID only'
  shared[0] = shared[0][0].toUpperCase() + shared[0].slice(1)
  return listFormat.format(shared)
}

const labels = {
  identity: ['Sign in with Door', 'Use my player ID to sign in on this site.'],
  profile: ['Show my profile', 'Share my display name and color.'],
  saves: ['Save my progress online', 'Load and update this game’s cloud saves.'],
  souvenirs: ['Save this game’s keepsakes', 'Include items I found here as a guest.'],
  inventory: ['See all my keepsakes', 'See items from every game and where I got them.'],
  scores: ['Post scores to the leaderboard'],
}

export function choices(permissions, allowed, signedIn) {
  const scopes = new Set([...permissions, ...allowed])
  return Object.keys(labels).filter(
    (s) => scopes.has(s) && (signedIn || s === 'profile' || s === 'inventory'),
  )
}

export function confirmation(game, scopes) {
  if (!scopes.length) return 'Stopped sharing with ' + game
  if (scopes.length === 1) {
    const effect = {
      identity: 'recognize you on your next visit',
      profile: 'see your name and color',
      saves: 'save your progress online',
      souvenirs: 'save its keepsakes to your account',
      inventory: 'see your keepsakes',
      scores: 'post scores to its leaderboard',
    }
    if (effect[scopes[0]]) return game + ' can now ' + effect[scopes[0]]
  }
  return 'Sharing updated for ' + game
}

export function accessOptions(scopes, allowed, name) {
  const list = el('div', 'permission-list')
  const inputs = new Map()
  let leaderboard
  for (const scope of scopes) {
    const input = el('input')
    input.type = 'checkbox'
    input.value = scope
    input.checked = allowed.includes(scope)
    inputs.set(scope, input)
    const label = el('label', 'permission')
    const [title, description] = labels[scope]
    const detail = el('small', '', description)
    if (scope === 'scores') leaderboard = detail
    const text = el('span')
    text.append(el('b', '', title), detail)
    label.append(input, text)
    list.append(label)
  }
  function selected() {
    const enabled = scopes.filter((s) => inputs.get(s).checked)
    if (leaderboard) {
      leaderboard.textContent =
        'Other players will see “' + (enabled.includes('profile') ? name : 'Player') + '”.'
    }
    return enabled
  }
  return { list, selected }
}
