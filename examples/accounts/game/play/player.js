// The page side. Call it with your createDoor() adapter.
const guestKey = 'game.guest'

function guestSession(value) {
  try {
    if (value === undefined) return localStorage.getItem(guestKey)
    if (value === null) localStorage.removeItem(guestKey)
    else localStorage.setItem(guestKey, value)
  } catch {
    // Without storage a guest lasts until the page closes.
  }
  return null
}

export function doorPlayer(door, onChange) {
  let current = null
  let visit = 0

  async function request(path, { ticket, session = current?.session, method = 'POST' } = {}) {
    const headers = {}
    if (session) headers.Authorization = 'Bearer ' + session
    if (ticket) headers['Door-Ticket'] = ticket
    const response = await fetch(path, { method, headers, credentials: 'omit', cache: 'no-store' })
    const body = await response.json()
    if (!response.ok) throw Object.assign(Error(body.error), { status: response.status })
    return body
  }
  async function useTicket() {
    const { token } = await door.ticket()
    const guest = guestSession()
    const next = await request('/door/session', { ticket: token, session: guest })
    if (next.outcome === 'guest-kept') guestSession(null)
    return next
  }
  async function useGuest() {
    const session = guestSession()
    if (session) {
      try {
        const player = await request('/me', { session, method: 'GET' })
        return { session, guest: true, player }
      } catch (error) {
        if (error.status !== 401) throw error
      }
    }
    const next = await request('/door/guest', { session: null })
    guestSession(next.session)
    return next
  }
  async function change(load) {
    const mine = ++visit
    const next = await load()
    // The player may have left, or signed in again, while we waited.
    if (mine === visit) onChange((current = next))
  }

  // A player who approved this game before is signed in without a prompt.
  // Everyone else starts playing right away as a guest.
  const resume = () => change(() => useTicket().catch(useGuest))
  door.on('enter', () => resume().catch(() => onChange(null)))
  // Permission can also arrive from the viewer's own menu, or right after the
  // player creates an account.
  door.on('player', async () => {
    if (current?.guest) return change(useTicket).catch(() => {})
    if (!current) return
    try {
      await door.ticket()
    } catch (error) {
      // Only a revoked permission ends the session. An outage shouldn't.
      if (error.message.startsWith('Sign in and grant permission') && current && !current.guest)
        change(useGuest).catch(() => onChange(null))
    }
  })
  door.on('leave', () => {
    visit++
    current = null
  })

  return {
    // Call from a button. Resolves to false if the player says no.
    async signIn() {
      if (!(await door.connect())) return false
      await change(useTicket)
      return true
    },
    // Call your own game's routes as the current player. Signed-in sessions are
    // short, so a long visit quietly trades a fresh ticket for a new one.
    async request(path, options) {
      try {
        return await request(path, options)
      } catch (error) {
        if (error.status !== 401 || !current || current.guest) throw error
        await change(useTicket)
        return request(path, options)
      }
    },
  }
}
