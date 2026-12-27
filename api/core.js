import { createHash, randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export const secret = () => randomBytes(32).toString('base64url')
export const digest = (value) => createHash('sha256').update(value).digest('base64url')

export class Problem extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export function check(ok, message = 'Invalid request.', status = 400) {
  if (!ok) throw new Problem(status, message)
}
export function origin(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Problem(400, 'Use a valid origin.')
  }
  check(
    url.origin === value &&
      (url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))),
    'Use an HTTPS origin or a local development port.',
  )
  return value
}
export function label(s, max = 32) {
  check(
    typeof s === 'string' &&
      s.trim().length > 0 &&
      s.length <= max &&
      !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(s),
    'Invalid text.',
  )
  return s.trim()
}
export function record(obj) {
  return obj !== null && typeof obj === 'object' && !Array.isArray(obj)
}
export function store(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL, created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS logins (
      id TEXT PRIMARY KEY, player TEXT NOT NULL REFERENCES players ON DELETE CASCADE,
      kind TEXT NOT NULL, publicKey BLOB, counter INTEGER, created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, player TEXT NOT NULL REFERENCES players ON DELETE CASCADE,
      expires INTEGER NOT NULL
    );
  `)
  return {
    db,
    run: (sql, ...args) => db.prepare(sql).run(...args),
    one: (sql, ...args) => db.prepare(sql).get(...args),
    all: (sql, ...args) => db.prepare(sql).all(...args),
    // A transaction is synchronous so no other request can interleave.
    write(fn) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = fn()
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
  }
}

export function bearer(req) {
  const token = /^Bearer ([\w.-]+)$/.exec(req.headers.authorization || '')?.[1]
  check(token, 'Sign in first.', 401)
  return token
}
export function session(store, token) {
  const row = store.one('SELECT * FROM sessions WHERE hash=? AND expires>?', digest(token), Date.now())
  check(row, 'Sign in again.', 401)
  return row
}
export function profile(store, player) {
  const person = store.one('SELECT id,name,color,created FROM players WHERE id=?', player)
  check(person, 'Sign in again.', 401)
  return person
}

// Request handlers are registered as public, browser-only, account or world.
// Only the trusted top-level client gets to make account decisions.
export function router({ client, store }) {
  const routes = new Map()
  const route = (verb, path, access, handler) => {
    const key = verb + ' ' + path
    if (routes.has(key)) throw Error('Duplicate route ' + key)
    routes.set(key, { access, handler })
  }
  async function serve(req, res) {
    const from = req.headers.origin
    const url = new URL(req.url, 'http://provider.local')
    const method = req.method === 'OPTIONS' ? req.headers['access-control-request-method'] : req.method
    const endpoint = routes.get(method + ' ' + url.pathname)
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Vary', 'Origin')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
    check(endpoint, 'No such endpoint.', 404)
    const { access, handler } = endpoint
    if (access === 'public' || access === 'world' || access === 'token') {
      res.setHeader('Access-Control-Allow-Origin', '*')
    } else {
      check(from === client, 'Open this from your Door browser.', 403)
      res.setHeader('Access-Control-Allow-Origin', client)
    }
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', method)
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
      res.setHeader('Access-Control-Max-Age', '600')
      res.writeHead(204).end()
      return
    }
    // Authenticate after reading the body so an interrupted request cannot outlive a sign-out.
    const body = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)
      ? await read(req, access === 'token')
      : {}
    const owner = access === 'account' ? session(store, bearer(req)) : null
    const result = await handler({ req, body, owner, query: url.searchParams })
    res.end(JSON.stringify(result ?? { ok: true }))
  }
  return {
    route,
    handler(req, res) {
      serve(req, res).catch((error) => {
        const expected = error instanceof Problem
        if (!expected) console.error('Door request failed', error.name, error.code)
        if (!res.headersSent) res.statusCode = expected ? error.status : 500
        res.end(JSON.stringify({ error: expected ? error.message : 'Request failed.' }))
      })
    },
  }
}

async function read(req, form) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    check(size <= 131072, 'Request too large.', 413)
    chunks.push(chunk)
  }
  if (form) {
    check(
      /^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type'] || ''),
      'invalid_request',
    )
    const params = new URLSearchParams(Buffer.concat(chunks).toString('utf8'))
    check(new Set(params.keys()).size === params.size, 'invalid_request')
    return Object.fromEntries(params)
  }
  if (size === 0) return {}
  check(/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''), 'Use JSON.', 415)
  let body
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new Problem(400, 'Invalid JSON.')
  }
  check(record(body), 'Send a JSON object.')
  return body
}
