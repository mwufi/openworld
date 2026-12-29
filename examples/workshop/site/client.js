import { projectURL } from '../../../sdk/workshop.js'

const key = 'door.workshop.owners.1'
const isOwnerKey = (value) => typeof value === 'string' && /^dwo_[\w-]{43}$/.test(value)
const slot = (id) => 'door.workshop.invite.' + id
export const id = location.pathname.match(/^\/p\/([\w-]+)/)?.[1] || 'market'
export const endpoint = '/v1/projects/' + id
export const url = location.origin + endpoint
const creation = 'door.workshop.creator'
const lastRequest = 'door.workshop.creating.' + id
export function creatorPass() {
  const pass = /^#create=(dwc_[\w-]{43})$/.exec(location.hash)?.[1]
  try {
    if (pass) sessionStorage.setItem(creation, pass)
    return pass || sessionStorage.getItem(creation)
  } catch {
    return pass
  }
}
export function clearPass() {
  try {
    sessionStorage.removeItem(creation)
  } catch {}
}
export function invitation() {
  const token = /^#invite=(dwi_[\w-]{43})$/.exec(location.hash)?.[1]
  if (location.hash) history.replaceState(null, '', location.pathname)
  try {
    if (token) sessionStorage.setItem(slot(id), token)
    return token || sessionStorage.getItem(slot(id))
  } catch {
    return token
  }
}
export function forgetInvite() {
  try {
    sessionStorage.removeItem(slot(id))
  } catch {}
}
export function projects() {
  try {
    const list = JSON.parse(localStorage.getItem(key))
    if (list && typeof list === 'object' && !Array.isArray(list)) return list
  } catch {}
  return {}
}
export function remember(id, ownerKey, name, temporaryId) {
  const list = projects()
  if (temporaryId) delete list[temporaryId]
  if (!ownerKey) delete list[id]
  else list[id] = { name, ownerKey }
  localStorage.setItem(key, JSON.stringify(list))
  if (ownerKey && projects()[id]?.ownerKey !== ownerKey) throw Error('Couldn’t save this key.')
  try {
    if (sessionStorage.getItem(lastRequest) === (temporaryId || id)) sessionStorage.removeItem(lastRequest)
  } catch {}
}
export function projectKey(file) {
  const project = projectURL(file.url)
  if (project.url.origin !== location.origin || project.revision !== undefined || !isOwnerKey(file.ownerKey))
    throw Error('Choose an owner key from this Workshop.')
  return project
}
function newOwnerKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return 'dwo_' + btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').slice(0, -1)
}
async function ownerDigest(value) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
}

// Keep a key under a temporary name until the provider assigns a project ID.
// Only the tab that started the request should reopen the project on reload.
export function pendingProjects() {
  return Object.entries(projects())
    .filter(([slot, data]) => /^pending-[a-f0-9]{64}$/.test(slot) && isOwnerKey(data?.ownerKey))
    .map(([temporaryId, { ownerKey, name }]) => ({ temporaryId, ownerKey, name }))
}
export function pendingHere() {
  try {
    if (location.hash) {
      sessionStorage.removeItem(lastRequest)
      return
    }
    const current = sessionStorage.getItem(lastRequest)
    if (current) return pendingProjects().find((item) => item.temporaryId === current)
  } catch {}
}
async function prepareCreation(name) {
  if (!globalThis.crypto?.subtle) return
  try {
    const info = await api('/.well-known/door-workshop.json')
    if (info?.ownerRecovery !== true) return
  } catch (error) {
    if (error.status === 404 || error.status === 405 || error instanceof SyntaxError) return
    throw error
  }
  const ownerKey = newOwnerKey()
  const digest = await ownerDigest(ownerKey)
  const temporaryId = 'pending-' + digest
  try {
    remember(temporaryId, ownerKey, name)
  } catch {
    return
  }
  try {
    sessionStorage.setItem(lastRequest, temporaryId)
  } catch {}
  return { name, ownerKey, digest, temporaryId }
}
function created(result, pending) {
  const ownerKey = result?.ownerKey ?? pending?.ownerKey
  if (typeof result?.id !== 'string' || !/^[\w-]{16}$/.test(result.id) || !isOwnerKey(ownerKey))
    throw Error('Workshop didn’t confirm the new project.')
  return { id: result.id, ownerKey, temporaryId: pending?.temporaryId, needsBackup: !!result.ownerKey }
}
export async function recoverCreation(pending) {
  const result = await api('/v1/owned-project', pending.ownerKey)
  return { ...created(result, pending), needsBackup: true }
}
export async function createProject(name, pass, data) {
  if (pendingProjects().some((item) => item.name === name))
    throw Error('Open My projects and check for this project before creating another copy.')
  const pending = await prepareCreation(name)
  const path = data instanceof Blob ? '/v1/projects/import' : '/v1/projects'
  try {
    const result = await api(path, pass, data, false, pending?.digest)
    return created(result, pending)
  } catch (error) {
    if (!pending) throw error
    if (error.status >= 400 && error.status < 500 && error.status !== 408) {
      remember(pending.temporaryId, null)
      throw error
    }
    // The write may have succeeded. Check once without submitting a second copy.
    try {
      return await recoverCreation(pending)
    } catch {
      throw Error('Couldn’t confirm the project. Reconnect and reload this page. Keep your browser data.')
    }
  }
}
export async function checkReplacement(next) {
  if (!isOwnerKey(next)) return
  try {
    const access = await api(endpoint + '/access', next)
    if (access.role === 'owner') return access
  } catch (error) {
    if (error.status !== 403) throw error
  }
}
export async function replaceOwnerKey(current) {
  if (!globalThis.crypto?.subtle) throw Error('Open Workshop over HTTPS or localhost to replace a key.')
  const list = projects()
  const saved = list[id]
  if (saved?.ownerKey !== current) throw Error('Reopen the project with your current owner key first.')
  // Keep both keys until the server confirms the switch. An explicit retry
  // can reuse this candidate even if the first request is still in flight.
  if (!isOwnerKey(saved.pendingOwnerKey)) saved.pendingOwnerKey = newOwnerKey()
  const next = saved.pendingOwnerKey
  try {
    localStorage.setItem(key, JSON.stringify(list))
  } catch {
    throw Error('Your key hasn’t changed. Allow browser storage before replacing it.')
  }
  const nextOwnerDigest = await ownerDigest(next)
  if (projects()[id]?.pendingOwnerKey !== next)
    throw Error('Couldn’t confirm the saved key. Reopen this project before trying again.')
  let result
  try {
    result = await api(endpoint + '/rotate', current, { nextOwnerDigest })
  } catch (error) {
    if (error.status === 400)
      throw Error('This Workshop doesn’t support saved replacements. Update the server first.')
  }
  if (result?.rotated === true) return next
  if (isOwnerKey(result?.ownerKey)) return result.ownerKey
  // A dropped reply can follow a successful commit. Never resend the write.
  if (await checkReplacement(next).catch(() => false)) return next
  throw Error(
    'Couldn’t confirm the replacement. Reconnect and reopen the project in this browser. Keep your browser data.',
  )
}
export async function api(path, token, data, remove = false, digest) {
  if (!path.startsWith('/') || path.startsWith('//')) throw Error('Unexpected Workshop address.')
  const target = new URL(path, location.origin)
  if (target.origin !== location.origin) throw Error('Unexpected Workshop address.')
  const upload = data instanceof Blob
  const archive = path === endpoint + '/history'
  const res = await fetch(target, {
    method: remove ? 'DELETE' : data ? 'POST' : 'GET',
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(digest ? { 'Door-Owner-Digest': digest } : {}),
      ...(data ? { 'Content-Type': upload ? 'application/x-ndjson' : 'application/json' } : {}),
    },
    body: upload ? data : data ? JSON.stringify(data) : undefined,
    redirect: 'error',
    credentials: 'omit',
    cache: 'no-store',
    signal: AbortSignal.timeout(archive || upload ? 60000 : 14000),
  })
  if (archive && res.ok) {
    if (res.headers.get('content-type')?.split(';')[0] !== 'application/x-ndjson')
      throw Error('This Workshop doesn’t support history downloads.')
    return res.blob()
  }
  const result = await res.json()
  if (!res.ok) throw Object.assign(Error(result?.error?.message || 'Try again.'), { status: res.status })
  return result
}
