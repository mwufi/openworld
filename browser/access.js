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
  return new Intl.ListFormat('en', { style: 'long' }).format(shared)
}
