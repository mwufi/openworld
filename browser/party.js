import { $, el, button } from './icons.js'
import { address, short } from './manifest.js'
import { project } from './projection.js'

const valid = (value) => typeof value === 'string' && /^[\w-]{16}$/.test(value)
const pathOf = (url) => url.origin + url.pathname
export function partyUI({ nav, player, show, close, message, notify, row }) {
  const buttonNode = $('party'),
    layer = $('party-layer'),
    content = $('content')
  if (!player.provider) return {}
  buttonNode.hidden = false
  const invite = location.hash.slice(1).match(/^party=([\w-]{16})$/)?.[1]
  if (invite) history.replaceState(null, '', location.pathname)
  let socket,
    code,
    roster,
    previous,
    last = 0,
    timeout
  const members = new Map()

  function clear() {
    clearTimeout(timeout)
    socket?.close()
    socket = code = previous = null
    buttonNode.setAttribute('aria-pressed', 'false')
    layer.replaceChildren()
    members.clear()
  }
  addEventListener('pagehide', clear)

  function updateList() {
    if (!roster?.isConnected) return
    roster.replaceChildren()
    if (!members.size) roster.append(el('p', '', 'Waiting for someone to join.'))
    for (const friend of members.values()) {
      const world = friend.world
      const here = world && world === pathOf(new URL(nav.href))
      const visit = world && !here ? () => nav.go(world) : null
      roster.append(
        row(
          friend.name,
          !world ? 'Connecting…' : here ? 'Here with you' : 'Visit ' + world,
          here ? 'party' : 'globe',
          visit,
        ),
      )
    }
  }
  function peer(data) {
    if (!valid(data.id) || !/^#[a-f0-9]{6}$/i.test(data.color)) return
    let member = members.get(data.id)
    if (!member) {
      if (members.size >= 7) return
      const name = short(data.name, 24),
        pin = el('div', 'party-pin', name)
      pin.hidden = true
      pin.style.setProperty('--badge', data.color)
      layer.append(pin)
      member = { name, pin }
      members.set(data.id, member)
    }
    const old = member.world
    if (
      data.world &&
      [data.x, data.y, data.z].every(Number.isFinite) &&
      Math.hypot(data.x, data.y, data.z) < 10000
    ) {
      const url = address(data.world, location.href)
      if (url.origin === location.origin || url.href !== pathOf(url)) return
      member.world = url.href
      member.position = { x: data.x, y: data.y + 0.35, z: data.z }
    }
    if (!old || member.world !== old) updateList()
  }

  // Publish only after a player deliberately joins. No session, fragment,
  // query parameters, inventory or camera orientation go over this socket.
  function tick(now) {
    if (!code || !nav.current) return
    const world = pathOf(new URL(nav.href))
    if (now - last >= 100 && socket.readyState === WebSocket.OPEN && !socket.bufferedAmount) {
      last = now
      const { x, y, z } = nav.pose
      const round = (n) => Math.round(n * 100) / 100
      const next = JSON.stringify({ type: 'position', world, x: round(x), y: round(y), z: round(z) })
      if (next !== previous) {
        socket.send(next)
        previous = next
      }
    }
    if (!members.size) return
    const map = project(nav.pose, innerWidth / innerHeight)
    for (const { world: other, position, pin } of members.values()) {
      const p = other === world && !nav.occluded && map(position)
      pin.hidden = !p || p.w < 0.5 || Math.abs(p.x) >= p.w * 0.96 || Math.abs(p.y) >= p.w * 0.9
      if (!pin.hidden) {
        pin.style.left = 50 + (50 * p.x) / p.w + '%'
        pin.style.top = 50 - (50 * p.y) / p.w + '%'
      }
    }
  }
  function connect(invitation) {
    if (socket) return
    if (invitation !== undefined && !valid(invitation))
      return message('Enter the 16 characters of a party code.')
    const target = new URL('/v1/party', player.provider.issuer)
    target.protocol = target.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = (socket = new WebSocket(target))
    timeout = setTimeout(() => {
      if (ws === socket && !code) ws.close()
    }, 10000)
    close()
    notify('Connecting to party…', 'party')
    ws.onopen = () => {
      if (ws === socket) ws.send(JSON.stringify({ type: 'join', code: invitation, ...player.profile }))
    }
    ws.onmessage = (event) => {
      if (ws !== socket) return
      try {
        const m = JSON.parse(event.data)
        if (m.type === 'joined' && valid(m.code) && !code) {
          clearTimeout(timeout)
          code = m.code
          buttonNode.setAttribute('aria-pressed', 'true')
          for (const friend of m.peers) peer(friend)
          tick(performance.now())
          if (!$('panel').open) open()
        } else if (m.type === 'peer' && code) peer(m.member)
        else if (m.type === 'left') {
          members.get(m.id)?.pin.remove()
          members.delete(m.id)
          updateList()
        }
      } catch {
        ws.close()
      }
    }
    ws.onclose = (event) => {
      if (ws !== socket) return
      const visible = roster?.isConnected && $('panel').open
      clear()
      if (visible) close()
      notify(
        event.code === 1008 ? 'This party is full or has ended.' : 'Party disconnected. Try again.',
        'party',
      )
    }
  }
  function open(prefill = '') {
    show('Travel together')
    if (code) {
      const share = location.origin + '/#party=' + code
      const field = el('input')
      field.value = code
      field.readOnly = true
      field.setAttribute('aria-label', 'Your party code')
      field.onclick = () => field.select()
      const copy = button('Copy invite', async () => {
        try {
          await navigator.clipboard.writeText(share)
          message('Invite link copied.')
        } catch {
          field.select()
          message('Copy the selected code.')
        }
      })
      const pair = el('div', 'line')
      pair.append(field, copy)
      roster = el('div', 'stack')
      content.append(
        el('p', '', 'Share this code privately. Anyone with it can join until everyone leaves.'),
        pair,
        el('h2', '', 'Other travelers'),
        roster,
        button(
          'Leave party',
          () => {
            clear()
            close()
            notify('Left the party')
          },
          'subtle',
        ),
      )
      updateList()
      return
    }
    if (socket) {
      content.append(
        button(
          'Cancel connection',
          () => {
            clear()
            close()
          },
          'subtle',
        ),
      )
      return
    }
    const form = el('form'),
      field = el('input')
    field.placeholder = 'Enter a party code'
    field.setAttribute('aria-label', 'Party code')
    field.spellcheck = false
    field.autocomplete = 'off'
    field.value = prefill
    const submit = el('button', prefill ? 'primary' : 'subtle', 'Join party')
    form.append(field, submit)
    form.onsubmit = (e) => {
      e.preventDefault()
      connect(field.value.trim())
    }
    const start = button('Start a party', () => connect(), prefill ? 'subtle' : 'primary')
    content.append(
      el('p', '', 'See where friends are and visit their worlds. Games still run separately.'),
      el(
        'p',
        '',
        'Joining shares your name, color, game address and position with the party and ' +
          new URL(player.provider.issuer).host +
          '. Names aren’t verified.',
      ),
      ...(prefill ? [form, start] : [start, form]),
    )
  }
  return { open, tick, clear, invite }
}
