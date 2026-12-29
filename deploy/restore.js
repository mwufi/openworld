// The database side of restore-accounts.mjs. It answers only while a one-time
// RESTORE_KEY is set, which takes write access to the Cloudflare account.
import { createHash, timingSafeEqual } from 'node:crypto'

const digest = (value) => createHash('sha256').update(value).digest()
const day = 24 * 60 * 60 * 1000

const refused = (error) => Response.json({ error: 'Cloudflare refused: ' + error.message }, { status: 502 })

export function isRestore(request, key) {
  return !!key && new URL(request.url).pathname === '/admin/restore' && request.method === 'POST'
}

export async function restore(request, { key, storage, session, restart, now = Date.now() }) {
  const given = request.headers.get('Authorization') ?? ''
  if (!timingSafeEqual(digest(given), digest('Bearer ' + key)))
    return Response.json({ error: 'Wrong key.' }, { status: 403 })
  const { time, bookmark, restart: again } = await request.json()
  if (again) return restart()
  const accounts = storage.sql.exec('SELECT count(*) AS n FROM players').one().n
  if (time === undefined && bookmark === undefined) return Response.json({ accounts, session })
  let target = bookmark
  if (target === undefined) {
    if (!Number.isFinite(time) || time >= now || time < now - 30 * day)
      return Response.json({ error: 'Choose a time in the last 30 days.' }, { status: 400 })
    try {
      target = await storage.getBookmarkForTime(time)
    } catch (error) {
      return refused(error)
    }
  }
  if (typeof target !== 'string' || !/^[\w-]{1,200}$/.test(target))
    return Response.json({ error: 'Invalid bookmark.' }, { status: 400 })
  // Nothing changes until the restart, so the caller has the undo bookmark first.
  try {
    return Response.json({ accounts, session, undo: await storage.onNextSessionRestoreBookmark(target) })
  } catch (error) {
    return refused(error)
  }
}
