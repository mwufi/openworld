// The database side, in SQLite. Port these four functions to whatever you use.
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

export function sqliteStore(file = ':memory:') {
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA foreign_keys=ON;
    -- Your player. Stats belong here, under an ID you own.
    CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY, coins INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL
    );
    -- Ways to reach that player. One player can have several.
    CREATE TABLE IF NOT EXISTS logins (
      issuer TEXT NOT NULL, subject TEXT NOT NULL,
      player TEXT NOT NULL REFERENCES players ON DELETE CASCADE,
      PRIMARY KEY (issuer, subject)
    );
    CREATE INDEX IF NOT EXISTS logins_player ON logins (player);
  `)
  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  const isGuest = (id) => !one('SELECT 1 FROM logins WHERE player=?', id)
  const owner = ({ issuer, subject }) =>
    one('SELECT player FROM logins WHERE issuer=? AND subject=?', issuer, subject)?.player

  function player(id) {
    const row = one('SELECT id,coins FROM players WHERE id=?', id)
    return row ? { ...row, guest: isGuest(id) } : null
  }
  function create() {
    const id = randomUUID()
    run('INSERT INTO players (id,created) VALUES (?,?)', id, Date.now())
    return id
  }
  function attach(id, { issuer, subject }) {
    run('INSERT INTO logins VALUES (?,?,?)', issuer, subject, id)
  }
  // Two tabs can sign in at once. One transaction keeps them on one player.
  function write(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  return {
    player,
    createGuest: () => player(create()),

    signIn: (login, guestId) =>
      write(() => {
        const known = owner(login)
        // The old account wins. Merging a guest's progress into it is a game
        // decision, since adding coins twice is an exploit.
        if (known) return { player: player(known), outcome: 'returning' }
        const keep = guestId && player(guestId)?.guest
        const id = keep ? guestId : create()
        attach(id, login)
        return { player: player(id), outcome: keep ? 'guest-kept' : 'new' }
      }),

    link: (id, login) =>
      write(() => {
        const known = owner(login)
        if (known) return known === id
        attach(id, login)
        return true
      }),

    // The rest is your game, not Door.
    addCoin(id) {
      run('UPDATE players SET coins=coins+1 WHERE id=?', id)
      return player(id)
    },
    close: () => db.close(),
  }
}
