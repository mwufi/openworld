// The database side of restore-accounts.mjs. It answers only while a one-time
// RESTORE_KEY is set, which takes write access to the Cloudflare account.
import { createHash, timingSafeEqual } from 'node:crypto'

const digest = (value) => createHash('sha256').update(value).digest()
const day = 24 * 60 * 60 * 1000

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
  try {
    if (time !== undefined) {
      if (!Number.isFinite(time) || time >= now || time < now - 30 * day)
        return Response.json({ error: 'Choose a time in the last 30 days.' }, { status: 400 })
      return Response.json({ bookmark: await storage.getBookmarkForTime(time) })
    }
    if (bookmark === undefined)
      return Response.json({ accounts, session, bookmark: await storage.getCurrentBookmark() })
    if (typeof bookmark !== 'string' || !/^[\w-]{1,200}$/.test(bookmark))
      return Response.json({ error: 'Invalid bookmark.' }, { status: 400 })
    // Nothing changes until the restart, so the caller has the undo bookmark first.
    return Response.json({ accounts, session, undo: await storage.onNextSessionRestoreBookmark(bookmark) })
  } catch (error) {
    return Response.json({ error: 'Cloudflare refused: ' + error.message }, { status: 502 })
  }
}
