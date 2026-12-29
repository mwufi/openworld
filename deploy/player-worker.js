// Run the reference player service on Cloudflare. One Durable Object holds the
// database, so requests are handled in order just like the Node version.
import { DurableObject } from 'cloudflare:workers'
import { schema } from '../examples/player-service/core.js'
import { service } from '../examples/player-service/app.js'
import { isRestore, restore } from './restore.js'

function openStore(storage) {
  const { sql } = storage
  // Node returns stored bytes as a Uint8Array. Match it.
  const plain = (row) => {
    for (const key in row) if (row[key] instanceof ArrayBuffer) row[key] = new Uint8Array(row[key])
    return row
  }
  const all = (query, ...args) =>
    sql
      .exec(query, ...args)
      .toArray()
      .map(plain)
  sql.exec(schema)
  return {
    db: { exec: (query) => sql.exec(query) },
    run: (query, ...args) => void sql.exec(query, ...args),
    one: (query, ...args) => all(query, ...args)[0],
    all,
    write: (fn) => storage.transactionSync(fn),
  }
}

// The service was written for node:http. Give it the few parts it uses.
function answer(handler, request) {
  return new Promise((resolve) => {
    const url = new URL(request.url)
    const headers = new Headers()
    handler(
      {
        method: request.method,
        url: url.pathname + url.search,
        headers: Object.fromEntries(request.headers),
        socket: { remoteAddress: request.headers.get('CF-Connecting-IP') ?? 'local' },
        async *[Symbol.asyncIterator]() {
          if (request.body) for await (const chunk of request.body) yield Buffer.from(chunk)
        },
      },
      {
        statusCode: 200,
        headersSent: false,
        setHeader: (name, value) => headers.set(name, value),
        writeHead(status) {
          this.statusCode = status
          return this
        },
        end(body) {
          this.headersSent = true
          resolve(new Response(this.statusCode === 204 ? null : body, { status: this.statusCode, headers }))
        },
      },
    )
  })
}

export class Players extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.session = crypto.randomUUID()
    ctx.blockConcurrencyWhile(async () => {
      const { handler } = await service({
        client: env.DOOR_CLIENT,
        issuer: env.DOOR_ISSUER,
        redirects: JSON.parse(env.DOOR_REDIRECTS || '[]'),
        gameKeys: JSON.parse(env.DOOR_GAME_KEYS || '{}'),
        signups: Number(env.DOOR_SIGNUPS || 30),
        store: openStore(ctx.storage),
      })
      this.handler = handler
    })
  }
  fetch(request) {
    const key = this.env.RESTORE_KEY
    if (isRestore(request, key))
      return restore(request, {
        key,
        storage: this.ctx.storage,
        session: this.session,
        // A prepared restore happens as the database restarts. This request gets no reply.
        restart: () => this.ctx.abort('Restarting to restore accounts'),
      })
    return answer(this.handler, request)
  }
}

export default {
  fetch: (request, env) => env.PLAYERS.get(env.PLAYERS.idFromName('players')).fetch(request),
}
