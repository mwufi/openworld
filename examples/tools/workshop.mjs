// Requires only Node 24. Keys never belong in a game's public files or logs.
import { mkdir, open, unlink, writeFile } from 'node:fs/promises'
import { createHash, randomBytes } from 'node:crypto'
import { constants } from 'node:fs'
import { join } from 'node:path'
import { webAddress } from '../../sdk/links.js'
import { checkPlot } from '../../sdk/plot.js'
import { projectURL, workshopProtocol } from '../../sdk/workshop.js'
import { historyType, historyLimit, parseHistory } from '../workshop/history.js'

const limit = 384 * 1024
const help = `Use node examples/tools/workshop.mjs with one of these commands

  create DIR [source.json]     Make a copy of the market or import a kit and layout
  archive DIR FILE.ndjson      Save all published versions to a new file for Git
  import DIR FILE.ndjson       Publish a copy of a history with a new owner key
  recover DIR                  Finish a create or import after a lost response
  pull PROJECT_URL DIR         Check out an approved version without a key
  propose DIR "short note"     Submit layout.json and assets.json using DOOR_INVITE
  invite DIR [scope]           Save a one-use link for district, layout or texture:sign
  review DIR [change]          List pending changes or inspect one before publishing
  merge DIR change             Preview a stale proposal alongside the latest release
  publish DIR change base      Approve one change. For a merge append the reviewed checksum
  restore DIR revision base    Publish an older snapshot as a new version
  invite-creator DIR           As operator, save a one-project starter link privately

Use an empty new path for create or pull. Set WORKSHOP_ORIGIN to choose the service.
For one hosted project, set DOOR_CREATOR_INVITE to the one-use link from the operator.
Provide WORKSHOP_ADMIN_KEY only for operator actions on an explicitly configured host.
Keep the entire owner directory private. Send only the invite link to a contributor.`

const privateFile = { flag: 'wx', mode: 0o600, flush: true }
const format = (value) => JSON.stringify(value, null, 2) + '\n'
async function file(path, archive = false) {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stats = await handle.stat()
    const max = archive ? historyLimit : limit
    if (!stats.isFile() || stats.size > max)
      throw Error(archive ? 'Choose a history file up to 48 MiB.' : 'Expected a JSON file up to 384 KiB.')
    const data = Buffer.alloc(stats.size + 1)
    let at = 0
    while (at < data.length) {
      const { bytesRead } = await handle.read(data, at, data.length - at)
      if (!bytesRead) break
      at += bytesRead
    }
    if (at !== stats.size) throw Error('The file changed while reading it.')
    if (archive) {
      const bytes = data.subarray(0, at)
      await parseHistory([bytes])
      return bytes
    }
    try {
      return JSON.parse(data.toString('utf8', 0, at))
    } catch {
      throw Error('Check JSON in ' + path + '.')
    }
  } finally {
    await handle.close()
  }
}
const save = (dir, name, data) => writeFile(join(dir, name), JSON.stringify(data) + '\n', privateFile)
function origin(value) {
  if (!value || webAddress(value).origin !== value)
    throw Error('Use a bare Workshop origin without a trailing slash.')
  return value
}
async function request(url, key, body, ownerDigest) {
  const upload = Buffer.isBuffer(body)
  const download = url.endsWith('/history')
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(key ? { Authorization: 'Bearer ' + key } : {}),
      ...(ownerDigest ? { 'Door-Owner-Digest': ownerDigest } : {}),
      ...(body ? { 'Content-Type': upload ? historyType : 'application/json' } : {}),
    },
    body: upload ? body : body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(upload || download ? 60000 : 12000),
    redirect: 'error',
    credentials: 'omit',
  })
  const chunks = []
  let bytes = 0
  for await (const chunk of response.body) {
    if ((bytes += chunk.length) > (download ? historyLimit : limit)) throw Error('Response too large.')
    chunks.push(chunk)
  }
  if (download && response.ok) {
    if (response.headers.get('content-type')?.split(';')[0] !== historyType)
      throw Error('Expected a Door history.')
    const info = await parseHistory(chunks)
    return { bytes: Buffer.concat(chunks), revision: info.rows.at(-1).revision, versions: info.rows.length }
  }
  let value
  try {
    value = JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    throw Error('Workshop returned invalid JSON.')
  }
  if (!response.ok) {
    const reason = value?.error
    const message =
      reason && typeof reason.code === 'string' && typeof reason.message === 'string'
        ? JSON.stringify({
            code: reason.code.slice(0, 40),
            message: reason.message.slice(0, 220),
            path: typeof reason.path === 'string' ? reason.path.slice(0, 120) : undefined,
          })
        : 'Workshop returned HTTP ' + response.status
    throw Object.assign(Error(message), { status: response.status })
  }
  return value
}
function check(kit, layout) {
  const result = checkPlot(kit, layout)
  if (!result.ok) throw Error(JSON.stringify(result.error))
  return result
}
async function checkout(url, dir) {
  const target = projectURL(url)
  const value = await request(url + '/source')
  if (
    value.protocol !== workshopProtocol ||
    value.id !== target.id ||
    (target.revision !== undefined && value.revision !== target.revision)
  )
    throw Error('Unexpected project.')
  const { name, revision, kit, layout, assets } = value
  check(kit, layout)
  await save(dir, 'project.json', { url, revision })
  for (const [k, v] of Object.entries({ kit, layout, assets })) {
    const output = format(v)
    await writeFile(
      join(dir, k + '.json'),
      Buffer.byteLength(output) > limit ? JSON.stringify(v) : output,
      privateFile,
    )
  }
  return { name, url, revision, dir }
}
function invitation() {
  try {
    const link = webAddress(process.env.DOOR_INVITE)
    const id = /^\/p\/([\w-]{16})\/?$/.exec(link.pathname)?.[1]
    const key = /^#invite=(dwi_[\w-]{43})$/.exec(link.hash)?.[1]
    if (id && key && !link.search) return { url: link.origin + '/v1/projects/' + id, key }
  } catch {}
  throw Error('Put the contributor link in DOOR_INVITE. Use the link exactly as sent.')
}
function number(n) {
  if (!/^(0|[1-9]\d{0,9})$/.test(n)) throw Error('Give an explicit revision number.')
  return Number(n)
}
function change(value) {
  if (!/^[a-f0-9]{32}$/.test(value)) throw Error('Provide the change ID from review.')
  return value
}

function creator(command) {
  const { DOOR_CREATOR_INVITE: link, WORKSHOP_ORIGIN: host, WORKSHOP_ADMIN_KEY: key } = process.env
  if (link && command !== 'invite-creator') {
    if (key) throw Error('Use the creator link without an operator key.')
    const url = webAddress(link)
    const pass = /^#create=(dwc_[\w-]{43})$/.exec(url.hash)?.[1]
    if (!pass || url.pathname !== '/' || url.search || (host && url.origin !== host))
      throw Error('Use the original creator link for this Workshop.')
    return { host: url.origin, key: pass }
  }
  if (key && !host) throw Error('Set WORKSHOP_ORIGIN explicitly before using an operator key.')
  return { host: origin(host || 'http://localhost:' + (process.env.WORKSHOP_PORT || 8087)), key }
}

const pending = '.door-pending.json'
const validKey = (key) => typeof key === 'string' && /^dwo_[\w-]{43}$/.test(key)

async function finishProject(dir, host, id, ownerKey, staged) {
  if (!/^[\w-]{16}$/.test(id) || !validKey(ownerKey)) throw Error('Invalid project credentials.')
  const url = host + '/v1/projects/' + id
  await save(dir, '.door-owner.json', { url, ownerKey })
  if (staged) await unlink(join(dir, pending))
  return {
    ...(await checkout(url, dir)),
    manage: host + '/p/' + id,
    privateKeyFile: join(dir, '.door-owner.json'),
  }
}

async function recover(dir) {
  const { host, ownerKey } = await file(join(dir, pending))
  if (!validKey(ownerKey)) throw Error('Use the original pending key file.')
  const { id } = await request(origin(host) + '/v1/owned-project', ownerKey)
  return finishProject(dir, host, id, ownerKey, true)
}

async function createProject(dir, host, key, input) {
  const config = await request(host + '/.well-known/door-workshop.json')
  if (config.protocol !== workshopProtocol || config.origin !== host) throw Error('Unexpected Workshop.')
  const endpoint = host + '/v1/projects' + (Buffer.isBuffer(input) ? '/import' : '')
  await mkdir(dir, { mode: 0o700 })
  await writeFile(join(dir, '.gitignore'), '.door-*\n', privateFile)
  if (config.ownerRecovery !== true) {
    const { id, ownerKey } = await request(endpoint, key, input)
    return finishProject(dir, host, id, ownerKey, false)
  }
  // Write the only copy of this key before spending a one-use invitation.
  // A lost reply may mean the server already published the entire history.
  const ownerKey = 'dwo_' + randomBytes(32).toString('base64url')
  await save(dir, pending, { host, ownerKey })
  const digest = createHash('sha256').update(ownerKey).digest('hex')
  let result
  try {
    result = await request(endpoint, key, input, digest)
  } catch (error) {
    if (error.status >= 400 && error.status < 500) throw error
    try {
      result = await request(host + '/v1/owned-project', ownerKey)
    } catch {
      throw Error(
        'Couldn’t confirm publication. Keep this directory private and run recover with the same directory when reconnected.',
      )
    }
  }
  return finishProject(dir, host, result.id, result.ownerKey ?? ownerKey, true)
}

async function run([cmd, dir, arg, base, merge, ...extra]) {
  if (!cmd || cmd === '--help') {
    console.log(help)
    return
  }
  if (!dir || extra.length || (merge !== undefined && (cmd !== 'publish' || !/^[a-f0-9]{64}$/.test(merge))))
    throw Error(help)
  if (cmd === 'recover' && arg === undefined) return recover(dir)
  if (cmd === 'create' || cmd === 'import' || cmd === 'invite-creator') {
    const { host, key } = creator(cmd)
    if (cmd === 'invite-creator') {
      if (!key || arg) throw Error('Set WORKSHOP_ADMIN_KEY and supply a new private directory.')
      await mkdir(dir, { mode: 0o700 })
      await writeFile(join(dir, '.gitignore'), '.door-*\n', privateFile)
      const result = await request(host + '/v1/creator-invites', key, {})
      if (!/^[\w-]{16}$/.test(result.id) || !/^dwc_[\w-]{43}$/.test(result.key))
        throw Error('Unexpected creator invite.')
      const inviteFile = join(dir, '.door-creator-' + result.id + '.txt')
      await writeFile(inviteFile, host + '/#create=' + result.key + '\n', privateFile)
      return { id: result.id, inviteFile, expires: result.expires }
    }
    let input = {}
    if (cmd === 'import') {
      if (!arg || !arg.endsWith('.ndjson') || base) throw Error(help)
      input = await file(arg, true)
    } else if (arg) {
      const { name, kit, layout, assets } = await file(arg)
      check(kit, layout)
      input = { name, kit, layout, assets }
    }
    return createProject(dir, host, key, input)
  }
  if (cmd === 'pull' && arg) {
    projectURL(dir)
    await mkdir(arg, { mode: 0o700 })
    return checkout(dir, arg)
  }
  if (cmd === 'propose' && arg) {
    // The destination and key come from the same invitation. A collaborator's
    // layout, local settings or a redirect cannot redirect that credential.
    const { url, key } = invitation()
    const local = await file(join(dir, 'project.json'))
    if (local.url !== url) throw Error('Pull this project using the exact public URL for this invite.')
    const { kit } = await request(url)
    const layout = await file(join(dir, 'layout.json'))
    check(kit, layout)
    const assets = await file(join(dir, 'assets.json'))
    return request(url + '/proposals', key, { layout, note: arg, assets })
  }
  if (!['invite', 'review', 'merge', 'publish', 'restore', 'archive'].includes(cmd)) throw Error(help)
  const { url, ownerKey } = await file(join(dir, '.door-owner.json'))
  const { url: project, id } = projectURL(url)
  if (!/^dwo_[\w-]{43}$/.test(ownerKey)) throw Error('Use the owner’s original private key file.')
  if (cmd === 'archive') {
    if (!arg || !arg.endsWith('.ndjson') || base) throw Error(help)
    const { bytes, revision, versions } = await request(url + '/history', ownerKey)
    await writeFile(arg, bytes, privateFile)
    return { file: arg, revision, versions }
  }
  if (cmd === 'invite') {
    if (base) throw Error(help)
    const { revision } = await request(url)
    const result = await request(url + '/invites', ownerKey, { base: revision, scope: arg })
    if (!/^[\w-]{16}$/.test(result.id) || !/^dwi_[\w-]{43}$/.test(result.key))
      throw Error('Unexpected invite.')
    const inviteFile = join(dir, '.door-invite-' + result.id + '.txt')
    await writeFile(inviteFile, project.origin + '/p/' + id + '#invite=' + result.key + '\n', privateFile)
    return { inviteFile, expires: result.expires, scope: result.scope, project: url }
  }
  if (cmd === 'review') return request(url + (arg ? '/proposals/' + change(arg) : '/review'), ownerKey)
  if (cmd === 'merge') return request(url + '/proposals/' + change(arg) + '/merge', ownerKey)
  if (cmd === 'publish')
    return request(url + '/proposals/' + change(arg) + '/publish', ownerKey, { base: number(base), merge })
  return request(url + '/restore', ownerKey, { revision: number(arg), base: number(base) })
}
try {
  const result = await run(process.argv.slice(2))
  if (result) process.stdout.write(format(result))
} catch (error) {
  process.exitCode = 1
  console.error(error.message.replace(/dw[oic]_[\w-]+/g, '[private key]'))
}
