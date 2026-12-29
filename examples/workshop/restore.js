// Only install a complete backup into an unused volume. SQLite may create
// sidecar files even when opening a WAL database for read-only checks.
import { DatabaseSync } from 'node:sqlite'
import { createWriteStream } from 'node:fs'
import { link, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const data = process.env.DOOR_DATA || fileURLToPath(new URL('./data', import.meta.url))
const name = 'workshop.sqlite'

async function checkDestination() {
  const entries = await readdir(data)
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    if (entries.includes(name + suffix))
      throw Error(name + suffix + ' already exists. Restore into a new, empty volume.')
  }
}

function verify(path, bytes) {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const one = (sql) => db.prepare(sql).get()
    const size = one('PRAGMA page_size').page_size * one('PRAGMA page_count').page_count
    if (!bytes || bytes !== size || one('PRAGMA quick_check').quick_check !== 'ok')
      throw Error('The SQLite snapshot is incomplete or damaged.')
    const tables = one(`SELECT count(*) AS n FROM sqlite_schema WHERE type='table'
      AND name IN ('projects','revisions','proposals','invites','creators')`)
    if (tables.n !== 5 || !one("SELECT 1 FROM projects WHERE id='market' AND owner IS NULL"))
      throw Error('Expected a Workshop database from backup.js.')
    if (
      one('PRAGMA foreign_key_check') ||
      one(`SELECT 1 FROM projects p WHERE NOT EXISTS
        (SELECT 1 FROM revisions r WHERE r.project=p.id AND r.revision=p.head)`)
    )
      throw Error('The Workshop snapshot has missing records.')
  } finally {
    db.close()
  }
}

async function restore() {
  if (process.stdin.isTTY) throw Error('Redirect a Workshop backup to standard input.')
  await mkdir(data, { recursive: true, mode: 0o700 })
  await checkDestination()
  const stage = await mkdtemp(join(data, 'restore-'))
  const path = join(stage, name)
  try {
    const output = createWriteStream(path, { flags: 'wx', mode: 0o600, flush: true })
    await pipeline(process.stdin, output)
    verify(path, output.bytesWritten)
    await checkDestination()
    // Unlike rename, link fails if another process created the database meanwhile.
    await link(path, join(data, name))
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}

try {
  await restore()
  console.log('Restored Workshop. Check a known project before routing traffic here.')
} catch (error) {
  console.error('Workshop restore failed.', error.message)
  process.exitCode = 1
}
