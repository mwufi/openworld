// Read-only game integration. A Workshop provider never gets the keys to your game.
// Keep a trusted copy of the kit with the game, even when a layout lives elsewhere.
import { checkPlot } from './plot.js'
import { webAddress } from './links.js'

export const workshopProtocol = 'door-workshop/1'

export function projectURL(value) {
  const url = webAddress(value)
  if (/^https?:/.test(globalThis.location?.href)) webAddress(value, location.href)
  const match = /^\/v1\/projects\/(market|[\w-]{16})(?:\/revisions\/(0|[1-9]\d{0,9}))?$/.exec(url.pathname)
  if (!match || url.search || url.hash) throw Error('Use a public Workshop project URL or a pinned version.')
  return { url, id: match[1], revision: match[2] === undefined ? undefined : Number(match[2]) }
}

async function download(url, signal) {
  const response = await fetch(url, {
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal,
    cache: 'no-cache',
  })
  if (!response.ok || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '')) {
    await response.body?.cancel()
    throw Error('Couldn’t read this district (HTTP ' + response.status + ').')
  }
  const reader = response.body.getReader(),
    decoder = new TextDecoder()
  let size = 0,
    text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if ((size += value.length) > 256 * 1024) {
      await reader.cancel()
      throw Error('District data exceeds 256 KiB.')
    }
    text += decoder.decode(value, { stream: true })
  }
  return JSON.parse(text + decoder.decode())
}

export function validateDistrict(kit, scene, value) {
  const { url, id, revision } = projectURL(value)
  if (
    scene?.protocol !== workshopProtocol ||
    scene.id !== id ||
    (revision !== undefined && scene.revision !== revision) ||
    !Number.isSafeInteger(scene.revision) ||
    scene.revision < 0 ||
    scene.revision > 2_000_000_000
  )
    throw Error('Unexpected district or version.')
  const trusted = { ...kit, revision: scene.revision }
  const result = checkPlot(trusted, scene.layout)
  if (!result.ok) throw Object.assign(Error(result.error.message), result.error)
  // Never trust a provider to select a new host, slot or texture path.
  const assets = {}
  for (const slot of kit.textures ?? []) {
    if (!scene.assets || !Object.hasOwn(scene.assets, slot)) continue
    const { width, height, href } = scene.assets[slot]
    const expected = '/v1/projects/' + id + '/revisions/' + scene.revision + '/assets/' + slot + '.png'
    if (href !== expected || ![width, height].every((n) => Number.isInteger(n) && n >= 1 && n <= 128))
      throw Error('Unexpected texture for ' + slot + '.')
    assets[slot] = { width, height, href: url.origin + expected }
  }
  return { kit: trusted, revision: scene.revision, layout: scene.layout, assets, ...result }
}

export async function loadDistrict(value, kit, { signal, timeout = 5000 } = {}) {
  const { url } = projectURL(value)
  const deadline = AbortSignal.timeout(timeout)
  const scene = await download(url, signal ? AbortSignal.any([signal, deadline]) : deadline)
  return validateDistrict(kit, scene, value)
}
