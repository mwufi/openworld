// Write a consistent, restorable SQLite snapshot to stdout, even with WAL
// and active editors. The private object store only holds derived media.
import { DatabaseSync, backup } from 'node:sqlite'
import { mkdtemp, rm } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

if (process.stdout.isTTY) throw Error('Redirect the backup to a private file.')
const data = process.env.DOOR_DATA || fileURLToPath(new URL('./data', import.meta.url))
const source = new DatabaseSync(join(data, 'workshop.sqlite'), { readOnly: true })
const stage = await mkdtemp(join(data, 'backup-'))
const path = join(stage, 'workshop.sqlite')
try {
  await backup(source, path)
  const check = new DatabaseSync(path, { readOnly: true })
  try {
    if (check.prepare('PRAGMA quick_check').get().quick_check !== 'ok')
      throw Error('Workshop could not verify this backup.')
  } finally {
    check.close()
  }
  await pipeline(createReadStream(path), process.stdout)
} finally {
  source.close()
  await rm(stage, { recursive: true, force: true })
}
