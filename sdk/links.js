// Web links work without the Door runtime, game accounts or a provider.
const loopback = (host) => ['localhost', '127.0.0.1', '[::1]'].includes(host)
export const isID = (id) => typeof id === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(id)
export function short(s, max = 40) {
  if (
    typeof s !== 'string' ||
    !s.trim() ||
    s.length > max ||
    /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(s)
  )
    throw Error('Invalid Door label.')
  return s.trim()
}
export function webAddress(value, base) {
  const url = new URL(short(value, 2048), base)
  if (
    url.username ||
    url.password ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback(url.hostname)))
  ) {
    throw Error('Use HTTPS or a localhost URL without credentials.')
  }
  if (base && !loopback(new URL(base).hostname) && loopback(url.hostname))
    throw Error('A public world cannot open local addresses.')
  return url
}
export function address(value, base) {
  const url = webAddress(value, base)
  // The conventional manifest URL and its game directory name one world.
  const description = '.well-known/door.json'
  if (url.pathname.endsWith('/' + description)) url.pathname = url.pathname.slice(0, -description.length)
  if (url.hash && !isID(url.hash.slice(1))) throw Error('Invalid entrance name.')
  return url
}

// Never carry a launch query into a share link, a bookmark or a journal.
export function publicEntrance(value) {
  const url = address(value)
  url.search = ''
  return url.href
}

// A direct link may target an ordinary game page. A viewer needs a Doorway
// destination with a valid entrance, and runs on its own origin.
export function doorURL(destination, viewer) {
  const base = globalThis.location?.href
  const target = webAddress(destination)
  const onWeb = /^https?:/.test(base)
  if (onWeb) webAddress(destination, base)
  if (viewer === undefined) return target.href
  const client = webAddress(viewer)
  if (client.href !== client.origin + '/') throw Error('Supply the Door browser origin.')
  if (client.origin === target.origin) throw Error('Use a separate Door browser origin.')
  if (onWeb) webAddress(viewer, base)
  client.hash = 'visit=' + encodeURIComponent(publicEntrance(webAddress(destination, client).href))
  return client.href
}
