import { address, isID, short, webAddress } from '../sdk/links.js'
import { validPose } from '../sdk/geometry.js'
export { address, isID, short, webAddress }

export const protocol = 'doorway/2'
export const maxDoors = 32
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
function preview(raw, base) {
  if (raw === undefined) return
  if (!raw || typeof raw !== 'object' || (!raw.poster && !raw.video))
    throw Error('Provide a poster or preview video.')
  const media = {}
  for (const key of ['poster', 'video']) {
    if (raw[key] === undefined) continue
    const url = webAddress(raw[key], base)
    if (url.origin !== new URL(base).origin || url.hash) throw Error('Keep preview media on the game origin.')
    media[key] = url.href
  }
  return media
}
export function parseManifest(raw, base) {
  if (raw?.protocol !== protocol) throw Error('This page does not speak Doorway v2.')
  const canonical = root(base)
  const runtime = address(raw.runtime ?? './', canonical)
  if (runtime.origin !== new URL(canonical).origin) throw Error('The game must run on its own origin.')
  const doors = (raw.doors ?? []).map((d) => portal(d, canonical))
  if (doors.length > maxDoors || new Set(doors.map((d) => d.id)).size !== doors.length)
    throw Error('Invalid or duplicate entrance.')
  const { x = 0, y = 1.6, z = 0, yaw = 0, pitch = 0 } = raw.start || {}
  const start = { x, y, z, yaw, pitch, fov: 62 }
  if (!validPose(start)) throw Error('Invalid starting position.')
  const home = raw.entrance ?? doors[0]?.id
  const requires = raw.requires === undefined ? [] : raw.requires
  if (
    !Array.isArray(requires) ||
    requires.length > 8 ||
    new Set(requires).size !== requires.length ||
    !requires.every((id) => typeof id === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(id))
  )
    throw Error('Invalid device requirements.')
  if (home !== undefined && !doors.some((d) => d.id === home)) throw Error('Missing default entrance.')
  return {
    canonical,
    runtime: runtime.href,
    origin: runtime.origin,
    name: short(raw.name),
    doors,
    start,
    entrance: home,
    requires,
    media: preview(raw.preview, canonical),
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
