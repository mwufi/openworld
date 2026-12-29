import { check, label, profile, record, digest } from './core.js'
import { timingSafeEqual } from 'node:crypto'

function key(value) {
  check(
    typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,47}$/.test(value),
    'Use a short lowercase identifier.',
  )
  return value
}

export function games({ store, route, issuer, gameKeys }, access) {
  const { db, run, all, one, write } = store
  const { game } = access
  db.exec(`
    CREATE TABLE IF NOT EXISTS saves (
      player TEXT NOT NULL REFERENCES players ON DELETE CASCADE,
      world TEXT NOT NULL, slot TEXT NOT NULL, version INTEGER NOT NULL, content TEXT NOT NULL, updated INTEGER NOT NULL,
      PRIMARY KEY(player,world,slot)
    );
    CREATE TABLE IF NOT EXISTS items (
      player TEXT NOT NULL REFERENCES players ON DELETE CASCADE,
      world TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, icon TEXT NOT NULL,
      verified INTEGER NOT NULL, issued INTEGER NOT NULL,
      PRIMARY KEY(player,world,id)
    );
    CREATE TABLE IF NOT EXISTS scores (
      player TEXT NOT NULL REFERENCES players ON DELETE CASCADE,
      world TEXT NOT NULL, board TEXT NOT NULL, score INTEGER NOT NULL, achieved INTEGER NOT NULL,
      PRIMARY KEY(player,world,board)
    );
    CREATE INDEX IF NOT EXISTS board ON scores(world,board,score DESC);
  `)

  function save(player, world, slot, body) {
    return write(() => {
      const current = one(
        'SELECT version,content,updated FROM saves WHERE player=? AND world=? AND slot=?',
        player,
        world,
        slot,
      )
      const version = current?.version || 0
      if (!body)
        return {
          version,
          data: current ? JSON.parse(current.content) : null,
          updated: current?.updated ?? null,
        }
      check(version === body.version, 'A newer save exists. Load it before saving again.', 409)
      check(record(body.data) || body.data === null, 'Save an object or null.')
      const content = JSON.stringify(body.data)
      check(Buffer.byteLength(content) <= 65536, 'Saves can be up to 64 KiB.', 413)
      if (!current) {
        check(
          one('SELECT count(*) AS n FROM saves WHERE player=? AND world=?', player, world).n < 32,
          'Save slot limit reached.',
          409,
        )
      }
      const others = one(
        'SELECT coalesce(sum(length(content)),0) AS n FROM saves WHERE player=? AND NOT (world=? AND slot=?)',
        player,
        world,
        slot,
      ).n
      check(others + content.length <= 8388608, 'Your saves can take up to 8 MB in total.', 413)
      const updated = Date.now()
      run(
        `INSERT INTO saves VALUES(?,?,?,?,?,?)
        ON CONFLICT(player,world,slot) DO UPDATE SET version=excluded.version,content=excluded.content,updated=excluded.updated`,
        player,
        world,
        slot,
        version + 1,
        content,
        updated,
      )
      return { version: version + 1, data: body.data, updated }
    })
  }
  // The private journal has a namespace that no game origin can request.
  for (const verb of ['GET', 'PUT']) {
    route(verb, '/v1/journal', 'account', ({ owner, body }) =>
      save(owner.player, '', 'journal', verb === 'GET' ? null : body),
    )
    game(verb, '/v1/save', 'saves', ({ grant, query, body }) =>
      save(grant.player, grant.world, key(query.get('slot') ?? 'main'), verb === 'GET' ? null : body),
    )
  }

  function inventory(player) {
    return all(
      'SELECT world,id,name,icon,verified,issued FROM items WHERE player=? ORDER BY issued DESC',
      player,
    ).map((i) => ({ ...i, verified: !!i.verified }))
  }
  route('GET', '/v1/me/inventory', 'account', ({ owner }) => inventory(owner.player))
  game('GET', '/v1/inventory', 'inventory', ({ grant }) => inventory(grant.player))
  game('POST', '/v1/items', 'souvenirs', ({ grant, req, body }) => {
    const { player, world } = grant
    const id = key(body.id),
      name = label(body.name, 40)
    const icon = body.icon ?? 'star'
    check(
      ['star', 'key', 'badge', 'bolt', 'gem', 'wave', 'flag', 'moon'].includes(icon),
      'Unknown item icon.',
    )
    const proof = req.headers['x-door-game-key']
    const expected = gameKeys[world]
    if (proof !== undefined) {
      check(
        typeof expected === 'string' &&
          expected.length >= 32 &&
          timingSafeEqual(Buffer.from(digest(proof)), Buffer.from(digest(expected))),
        'Unknown game issuer.',
        403,
      )
    }
    const existing = one('SELECT verified FROM items WHERE player=? AND world=? AND id=?', player, world, id)
    if (!existing) {
      check(
        one('SELECT count(*) AS n FROM items WHERE player=? AND world=?', player, world).n < 128,
        'Item limit reached.',
        409,
      )
    }
    // A browser can collect cosmetic items. Only a configured game backend
    // can mark its own item verified, including upgrading a cosmetic copy.
    run(
      `INSERT INTO items VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(player,world,id) DO UPDATE SET name=excluded.name,icon=excluded.icon,verified=1,issued=excluded.issued
      WHERE items.verified=0 AND excluded.verified=1`,
      player,
      world,
      id,
      name,
      icon,
      Number(!!proof),
      Date.now(),
    )
    return inventory(player).find((i) => i.world === world && i.id === id)
  })

  function board({ world, player }, name) {
    return all(
      `SELECT s.score, s.achieved, s.player=? AS mine,
      CASE WHEN instr(g.scopes,'"profile"') > 0 THEN p.name ELSE 'Player' END AS name
      FROM scores s JOIN grants g ON g.world=s.world AND g.player=s.player
      JOIN players p ON p.id=s.player
      WHERE s.world=? AND board=? AND instr(g.scopes,'"scores"')>0
      ORDER BY score DESC,achieved ASC LIMIT 20`,
      player,
      world,
      name,
    ).map((entry) => ({ ...entry, mine: !!entry.mine }))
  }
  game('GET', '/v1/scores', 'scores', ({ grant, query }) => board(grant, key(query.get('board') ?? 'main')))
  game('POST', '/v1/scores', 'scores', ({ grant, body }) => {
    const name = key(body.board ?? 'main')
    check(Number.isSafeInteger(body.score) && body.score >= 0 && body.score <= 2147483647, 'Invalid score.')
    const { world, player } = grant
    if (!one('SELECT 1 FROM scores WHERE player=? AND world=? AND board=?', player, world, name)) {
      check(
        one('SELECT count(*) AS n FROM scores WHERE player=? AND world=?', player, world).n < 32,
        'Score board limit reached.',
        409,
      )
    }
    run(
      `INSERT INTO scores VALUES(?,?,?,?,?)
        ON CONFLICT(player,world,board) DO UPDATE SET score=excluded.score,achieved=excluded.achieved
        WHERE excluded.score>scores.score`,
      player,
      world,
      name,
      body.score,
      Date.now(),
    )
    return board(grant, name)
  })

  route('GET', '/v1/export', 'account', ({ owner: { player } }) => ({
    format: 'door-export/1',
    issuer,
    exported: Date.now(),
    player: profile(store, player),
    grants: access.list(player),
    inventory: inventory(player),
    saves: all('SELECT world,slot,version,updated,content FROM saves WHERE player=?', player).map(
      ({ content, ...row }) => ({ ...row, data: JSON.parse(content) }),
    ),
    scores: all('SELECT world,board,score,achieved FROM scores WHERE player=?', player),
  }))
}
