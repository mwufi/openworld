import { projectURL } from '../../sdk/workshop.js'

const key = 'door.workshop.owners.1'
const slot = (id) => 'door.workshop.invite.' + id
export const id = location.pathname.match(/^\/p\/([\w-]+)/)?.[1] || 'market'
export const endpoint = '/v1/projects/' + id
export const url = location.origin + endpoint
const creation = 'door.workshop.creator'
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
export function remember(id, ownerKey, name) {
  const list = projects()
  if (!ownerKey) delete list[id]
  else list[id] = { name, ownerKey }
  localStorage.setItem(key, JSON.stringify(list))
}
export function projectKey(file) {
  const project = projectURL(file.url)
  if (
    project.url.origin !== location.origin ||
    project.revision !== undefined ||
    !/^dwo_[\w-]{43}$/.test(file.ownerKey)
  )
    throw Error('Choose an owner key from this Workshop.')
  return project
}
export async function api(path, token, data, remove = false) {
  if (!path.startsWith('/') || path.startsWith('//')) throw Error('Unexpected Workshop address.')
  const target = new URL(path, location.origin)
  if (target.origin !== location.origin) throw Error('Unexpected Workshop address.')
  const upload = data instanceof Blob
  const archive = path === endpoint + '/history'
  const res = await fetch(target, {
    method: remove ? 'DELETE' : data ? 'POST' : 'GET',
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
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
