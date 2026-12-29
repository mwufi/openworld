import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { webAddress } from '../../sdk/links.js'
import { checkPlot, unrealRows } from '../../sdk/plot.js'
import { protocol, matches } from './repository.js'
import { Problem, fail, only } from './validation.js'
import { openAPI, instructions } from './contract.js'
import { format, historyLimit, historyType, exportHistory, parseHistory } from './history.js'

const maxBody = 384 * 1024
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const missing = () => fail(404, 'missing', 'This address doesn’t exist.')
const method = () => fail(405, 'method', 'This method isn’t available here.')

export function send(req, res, status, content, type = 'application/json', cache = false) {
  const bytes = Buffer.isBuffer(content)
    ? content
    : Buffer.from(type === 'application/json' ? JSON.stringify(content) : content)
  const headers = { 'Content-Type': type, 'Content-Length': bytes.length }
  if (cache) {
    const tag = '"' + hash(bytes) + '"'
    headers.ETag = tag
    headers['Cache-Control'] = 'public, no-cache'
    if (req.headers['if-none-match'] === tag) {
      res.writeHead(304, { ETag: tag, 'Cache-Control': headers['Cache-Control'] }).end()
      return
    }
  }
  if (type === 'video/mp4') {
    headers['Accept-Ranges'] = 'bytes'
    const { range } = req.headers
    if (
      range &&
      req.method === 'GET' &&
      (!req.headers['if-range'] || req.headers['if-range'] === headers.ETag)
    ) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range)
      const start = match && (match[1] ? Number(match[1]) : Math.max(0, bytes.length - Number(match[2])))
      const end =
        match && match[1] && match[2] ? Math.min(Number(match[2]), bytes.length - 1) : bytes.length - 1
      if (!match || start > end) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + bytes.length }).end()
        return
      }
      headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + bytes.length
      headers['Content-Length'] = end - start + 1
      res.writeHead(206, headers).end(bytes.subarray(start, end + 1))
      return
    }
  }
  res.writeHead(status, headers).end(req.method === 'HEAD' ? undefined : bytes)
}

async function json(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || ''))
    fail(415, 'json', 'Send application/json.')
  const chunks = []
  let length = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length
    if (length > maxBody) {
      req.resume()
      fail(413, 'body', 'Use at most 384 KiB of JSON.')
    }
    chunks.push(chunk)
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)))
  } catch {
    fail(400, 'json', 'Use a valid JSON body.')
  }
}

export function description(scene, media) {
  const prefix = '/v1/projects/' + scene.id + '/revisions/' + scene.revision
  const assets = Object.fromEntries(
    Object.entries(scene.assets).map(([id, { width, height }]) => [
      id,
      { width, height, href: prefix + '/assets/' + id + '.png' },
    ]),
  )
  return {
    ...scene,
    assets,
    ...(media
      ? {
          preview: {
            poster: prefix + '/poster.png',
            ...(media.offersVideo(scene) ? { video: prefix + '/tour.mp4' } : {}),
          },
        }
      : {}),
  }
}

const projectURL = /^\/v1\/projects\/(market|[a-zA-Z0-9_-]{16})(?:\/(.+))?$/
const publicURL = /^(?:revisions\/(0|[1-9]\d{0,9})(?:\/(.+))?|([^/]+|assets\/[^/]+))?$/
const fileURL =
  /^(?:source|unreal\.json|layout\.json|poster\.png|tour\.mp4|assets\/[a-z][a-z0-9-]{0,31}\.png)$/

function publicPath(path) {
  const match = publicURL.exec(path)
  if (!match) return
  const file = match[2] || match[3] || ''
  if (file && !fileURL.test(file)) return
  return { revision: match[1] === undefined ? undefined : Number(match[1]), file }
}

export function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'If-None-Match, Range')
  res.setHeader('Access-Control-Expose-Headers', 'ETag, Content-Range, Accept-Ranges')
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
}

export function servePublic(req, res, repo, id, route, media) {
  cors(res)
  if (req.method === 'OPTIONS') return res.writeHead(204).end()
  if (!['GET', 'HEAD'].includes(req.method)) method()
  const scene = repo.read(id, route.revision)
  const output = (data) => send(req, res, 200, data, 'application/json', true)
  switch (route.file) {
    case '':
      return output(description(scene, media))
    case 'source':
      return output(scene)
    case 'layout.json':
      return output(scene.layout)
    case 'unreal.json':
      return output(unrealRows(checkPlot(scene.kit, scene.layout).placements))
    default: {
      if (!media) missing()
      return media.get(scene, route.file).then(({ bytes, type }) => send(req, res, 200, bytes, type, true))
    }
  }
}

// The proxy can also enforce per-user quotas. Ignore client-supplied X-Forwarded-For.
function throttle() {
  const addresses = new Map()
  return (req, write) => {
    const ip = req.socket.remoteAddress
    const now = Date.now()
    let row = addresses.get(ip)
    if (!row || row.until <= now) {
      if (addresses.size >= 4096) addresses.delete(addresses.keys().next().value)
      row = { until: now + 60000, read: 0, write: 0 }
      addresses.set(ip, row)
    }
    if (write ? ++row.write > 120 : ++row.read > 1200)
      fail(429, 'busy', 'Please wait a minute and try again.')
  }
}

export function httpServer(handler) {
  const rate = throttle()
  const server = createServer(
    { requestTimeout: 15000, headersTimeout: 10000, maxHeaderSize: 8192 },
    async (req, res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('Cache-Control', 'no-store')
      try {
        if (req.url === '/health' && req.method === 'GET') return send(req, res, 200, { ok: true })
        rate(req, !['GET', 'HEAD', 'OPTIONS'].includes(req.method))
        await handler(req, res)
      } catch (error) {
        if (res.headersSent || req.aborted) return res.destroy()
        const safe = error instanceof Problem
        if (!safe) console.error('Workshop request failed', error.code || error.name)
        if (error.status === 429) res.setHeader('Retry-After', '60')
        const message = safe ? error.message : 'Workshop couldn’t complete that request.'
        send(req, res, safe ? error.status : 500, {
          error: { code: safe ? error.code : 'internal', message, path: safe ? error.path : undefined },
        })
      }
    },
  )
  server.setTimeout(45000)
  server.maxConnections = 256
  return server
}

function privateRoute(repo, id, path, key, verb, body) {
  const [action, handle, step, extra] = path.split('/')
  if (extra !== undefined) missing()
  if (verb === 'GET') {
    if (path === 'access') return repo.access(id, key)
    if (path === 'review') return repo.review(id, key)
    if (action === 'proposals' && handle && step === 'merge') return repo.previewMerge(id, key, handle)
    if (action === 'proposals' && handle && !step) return repo.proposal(id, key, handle)
  }
  if (verb === 'POST') {
    if (path === 'invites') return repo.invite(id, key, body)
    if (path === 'proposals') return repo.propose(id, key, body)
    if (path === 'restore') return repo.restore(id, key, body)
    if (path === 'rotate') return repo.rotate(id, key, body)
    if (action === 'proposals' && handle && step === 'publish') return repo.publish(id, key, handle, body)
  }
  if (verb === 'DELETE' && handle && !step) {
    if (action === 'invites') return repo.revoke(id, key, handle)
    if (action === 'proposals') return repo.decline(id, key, handle)
  }
  missing()
}

export function service({ repo, origin, allowLocal = false, adminKey = '', media, site }) {
  const base = webAddress(origin)
  if (base.origin !== origin) throw Error('Set the bare Workshop origin with no trailing slash.')
  if (allowLocal && !['localhost', '127.0.0.1', '[::1]'].includes(base.hostname))
    throw Error('Open project creation is only available on loopback.')
  if (adminKey && !/^[a-zA-Z0-9_-]{32,192}$/.test(adminKey))
    throw Error('Use a long random Workshop operator key.')
  const admin = adminKey && hash(adminKey)
  let importing = false
  let downloading = 0
  const developer = new Map([
    [
      '/openapi.json',
      [Buffer.from(JSON.stringify(openAPI(origin, { local: allowLocal }))), 'application/json'],
    ],
    ['/llms.txt', [instructions(origin, !!site), 'text/plain; charset=utf-8']],
    ['/sdk/LICENSE', [readFileSync(new URL('../../sdk/LICENSE', import.meta.url)), 'text/plain; charset=utf-8']],
  ])
  for (const name of ['index', 'geometry', 'links', 'login', 'workshop', 'door', 'plot', 'arch', 'three']) {
    developer.set('/sdk/' + name + '.js', [
      readFileSync(new URL('../../sdk/' + name + '.js', import.meta.url)),
      'text/javascript; charset=utf-8',
    ])
  }
  return httpServer(async (req, res) => {
    if (req.headers.host !== base.host) fail(421, 'host', 'Open the configured Workshop origin.')
    const verb = req.method
    const key = /^Bearer ([\w-]{32,192})$/.exec(req.headers.authorization ?? '')?.[1]
    const { pathname, search } = new URL(req.url, base)
    if (!req.url.startsWith('/') || req.url.startsWith('//')) missing()
    if (developer.has(pathname) || pathname === '/.well-known/door-workshop.json') {
      cors(res)
      if (verb === 'OPTIONS') return res.writeHead(204).end()
      if (!['GET', 'HEAD'].includes(verb)) method()
      if (developer.has(pathname)) return send(req, res, 200, ...developer.get(pathname), true)
      return send(
        req,
        res,
        200,
        {
          protocol,
          origin,
          openapi: '/openapi.json',
          agents: '/llms.txt',
          ...(site ? { sdk: '/sdk/door.tgz' } : {}),
          projects: '/v1/projects',
          ownerRecovery: true,
          history: { format, type: historyType, maxBytes: historyLimit, import: '/v1/projects/import' },
          sample: '/v1/projects/market',
          creation: allowLocal ? 'local' : admin ? 'operator' : 'closed',
          ...(admin ? { creatorInvites: '/v1/creator-invites' } : {}),
          formats: ['door-plot/draft-1'],
          inviteScopes: ['district', 'layout', 'texture:{slot}'],
          media: media ? ['image/png', ...(media.video ? ['video/mp4'] : [])] : [],
          limits: { bodyBytes: maxBody, textureEdge: 128, textureSlots: 8, revisionCount: repo.maxRevisions },
        },
        'application/json',
        true,
      )
    }
    if (!pathname.startsWith('/v1/')) {
      if (site && ['GET', 'HEAD'].includes(verb)) return site(req, res, pathname)
      missing()
    }
    if (search) fail(400, 'query', 'Send private keys in the Authorization header only.')
    const match = projectURL.exec(pathname)
    const id = match?.[1],
      path = match?.[2] || ''
    const route = id && publicPath(path)
    if (route && verb !== 'DELETE') return servePublic(req, res, repo, id, route, media)
    if (req.headers.origin && req.headers.origin !== origin)
      fail(403, 'origin', 'Open this Workshop directly.')
    if (pathname === '/v1/owned-project') {
      if (verb !== 'GET') method()
      if (!key) fail(401, 'key', 'Supply a Workshop owner key.')
      return send(req, res, 200, repo.ownedProject(key))
    }
    if (pathname === '/v1/creator-invites/access' && verb === 'GET' && admin) {
      return send(req, res, 200, repo.creator(key))
    }
    if (pathname === '/v1/creator-invites' || pathname.startsWith('/v1/creator-invites/')) {
      if (!matches(key, admin)) fail(403, 'operator', 'Only a Workshop operator can issue creator links.')
      if (pathname === '/v1/creator-invites') {
        if (verb === 'GET') return send(req, res, 200, { invites: repo.grants() })
        if (verb !== 'POST') method()
        only(await json(req), [])
        return send(req, res, 201, repo.grant())
      }
      const invitation = /^\/v1\/creator-invites\/([\w-]{16})$/.exec(pathname)
      if (!invitation || verb !== 'DELETE') missing()
      return send(req, res, 200, repo.cancel(invitation[1]))
    }
    if ((pathname === '/v1/projects' || pathname === '/v1/projects/import') && verb === 'POST') {
      const operator = matches(key, admin)
      const pass = !operator && admin && /^dwc_[\w-]{43}$/.test(key) ? key : undefined
      if (pass) repo.creator(pass)
      else if (!allowLocal && !operator)
        fail(403, 'operator', 'Ask the Workshop operator to create a district.')
      const ownerDigest = req.headers['door-owner-digest']
      if (ownerDigest !== undefined) repo.checkOwnerDigest(ownerDigest)
      if (pathname === '/v1/projects/import') {
        if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== historyType)
          fail(415, 'type', 'Send an NDJSON history file.')
        if (Number(req.headers['content-length']) > historyLimit)
          fail(413, 'history', 'History exceeds 48 MiB.')
        if (importing) fail(429, 'busy', 'Another import is running. Try again in a minute.')
        importing = true
        try {
          const data = await parseHistory(req.iterator({ destroyOnReturn: false }), repo.maxRevisions)
          return send(req, res, 201, repo.insert(data, pass, false, ownerDigest))
        } finally {
          importing = false
          req.resume()
        }
      }
      return send(req, res, 201, repo.create(await json(req), false, pass, ownerDigest))
    }
    if (!id) missing()
    if (!key) fail(401, 'key', 'Supply a Workshop key.')
    if (verb === 'GET' && path === 'history') {
      const { head, records } = exportHistory(repo, id, key)
      if (downloading >= 3) fail(429, 'busy', 'History exports are busy. Try again in a minute.')
      res.setHeader('Content-Type', historyType)
      res.setHeader('Content-Disposition', 'attachment; filename="Door-' + id + '-v' + head + '.ndjson"')
      downloading++
      try {
        return await pipeline(records, res)
      } finally {
        downloading--
      }
    }
    if (verb === 'DELETE' && !path) {
      const result = repo.remove(id, key, matches(key, admin))
      media?.purge().catch(() => console.error('Workshop will retry object cleanup.'))
      return send(req, res, 200, result)
    }
    const body = verb === 'POST' ? await json(req) : undefined
    const result = privateRoute(repo, id, path, key, verb, body)
    return send(req, res, 200, result)
  })
}
