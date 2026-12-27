import { validPose } from '../sdk/geometry.js'

export const protocol = 'doorway/2'
export const maxDoors = 32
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
export function root(value) {
  const url = address(value)
  url.hash = ''
  return url.href
}
export function portal(raw, base) {
  if (!raw || !isID(raw.id)) throw Error('Every entrance needs an ID.')
  const { x = 0, y = 0, z = 0, yaw = 0 } = raw
  if (![x, y, z, yaw].every(Number.isFinite) || Math.hypot(x, y, z) >= 9990)
    throw Error('Invalid entrance coordinates.')
  const door = { id: raw.id, name: short(raw.name || raw.id), x, y, z, yaw }
  if (raw.mode === 'link') {
    door.mode = 'link'
    door.href = webAddress(raw.href, base).href
  } else {
    if (raw.mode !== undefined && raw.mode !== 'live') throw Error('Unknown door mode.')
    if (raw.href) door.href = address(raw.href, base).href
  }
  return door
}
export function parseManifest(raw, base) {
  if (raw?.protocol !== protocol) throw Error('This page does not speak Doorway v2.')
  const canonical = root(base)
  const runtime = address(raw.runtime, canonical)
  if (runtime.origin !== new URL(canonical).origin) throw Error('The game must run on its own origin.')
  const doors = (raw.doors ?? []).map((d) => portal(d, canonical))
  if (doors.length > maxDoors || new Set(doors.map((d) => d.id)).size !== doors.length)
    throw Error('Invalid or duplicate entrance.')
  const { x = 0, y = 1.6, z = 0, yaw = 0, pitch = 0 } = raw.start || {}
  const start = { x, y, z, yaw, pitch, fov: 62 }
  if (!validPose(start)) throw Error('Invalid starting position.')
  const home = raw.entrance ?? doors[0]?.id
  if (home !== undefined && !doors.some((d) => d.id === home)) throw Error('Missing default entrance.')
  return {
    canonical,
    runtime: runtime.href,
    origin: runtime.origin,
    name: short(raw.name),
    doors,
    start,
    entrance: home,
    color: /^#[\da-f]{6}$/i.test(raw.color) ? raw.color : '#8ee7c1',
    permissions: Array.isArray(raw.permissions) ? raw.permissions.filter(isID).slice(0, 8) : [],
  }
}

export async function discover(value, signal, request = fetch) {
  const site = address(value)
  site.hash = ''
  const manifest = site.pathname.endsWith('.json') ? site : new URL('.well-known/door.json', site)
  const response = await request(manifest, {
    mode: 'cors',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal,
  })
  if (!response.ok) throw Error('Could not find a Door manifest at ' + manifest.host + '.')
  const reader = response.body.getReader(),
    decoder = new TextDecoder()
  let json = '',
    size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if ((size += value.length) > 65536) {
      await reader.cancel()
      throw Error('World description exceeds 64 KiB.')
    }
    json += decoder.decode(value, { stream: true })
  }
  return parseManifest(JSON.parse(json + decoder.decode()), site.href)
}
