import { $, el, button } from './icons.js'
import { address, short } from './manifest.js'
import { project } from './projection.js'
import './party.css'

const valid = (value) => typeof value === 'string' && /^[\w-]{16}$/.test(value)
const pathOf = (url) => url.origin + url.pathname
function inviteCode(value) {
  if (valid(value)) return value
  try {
    const url = new URL(value)
    if (
      url.origin === location.origin &&
      url.pathname === '/' &&
      !url.username &&
      !url.password &&
      !url.search
    )
      return url.hash.match(/^#party=([\w-]{16})$/)?.[1]
  } catch {}
}
export function partyUI({ enabled, nav, player, show, close, message, notify, row }) {
  const buttonNode = $('party'),
    layer = $('party-layer'),
    content = $('content')
  if (!enabled || !player.provider) return {}
  buttonNode.hidden = false
  const invite = location.hash.slice(1).match(/^party=([\w-]{16})$/)?.[1]
  if (invite) history.replaceState(null, '', location.pathname)
  let socket,
    code,
    roster,
    memberCount,
    nickname,
    partyColor,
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

  function memberRow(name, color, subtitle, visit) {
    const entry = row(name, subtitle, 'person', visit)
    const portrait = el('span', 'avatar')
    portrait.style.setProperty('--avatar', color)
    entry.firstElementChild.replaceWith(portrait)
    return entry
  }
  function updateList() {
    if (!roster?.isConnected) return
    memberCount.textContent = 'Party members · ' + (members.size + 1) + ' of 8'
    roster.replaceChildren(memberRow(nickname, partyColor, 'You'))
    if (!members.size) roster.append(el('p', '', 'Waiting for someone to join.'))
    for (const friend of members.values()) {
      const world = friend.world
      const here = world && world === pathOf(new URL(nav.href))
      const visit = world && !here ? () => nav.go(world) : null
      // Only use a familiar game name for a matching directory URL.
      const known = nav.settings.worlds.find((entry) => entry.href === world)
      const target = known?.name || world
      const entry = memberRow(
        friend.name,
        friend.color,
        !world ? 'Connecting…' : here ? 'Here with you' : 'Visit ' + target,
        visit,
      )
      if (world) entry.title = world
      roster.append(entry)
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
      member = { name, color: data.color, pin }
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
  function screen(title, back) {
    show(title, back)
    $('panel').dataset.view = 'player'
  }
  function connect(invitation, name) {
    if (socket) return
    try {
      nickname = short(name, 24)
      partyColor = player.profile.color
    } catch {
      return message('Enter a party name with up to 24 characters.')
    }
    const target = new URL('/v1/party', player.provider.issuer)
    target.protocol = target.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = (socket = new WebSocket(target))
    timeout = setTimeout(() => {
      if (ws === socket && !code) ws.close()
    }, 10000)
    screen(invitation ? 'Joining party…' : 'Starting party…')
    const cancel = () => {
      if (ws === socket && !code) clear()
    }
    const panel = $('panel')
    const waiting = button(
      'Cancel',
      () => {
        cancel()
        close()
      },
      'subtle',
    )
    content.append(waiting)
    const pending = () => panel.open && waiting.isConnected
    panel.addEventListener('close', cancel, { once: true })
    ws.onopen = () => {
      if (ws === socket && pending())
        ws.send(JSON.stringify({ type: 'join', code: invitation, name: nickname, color: partyColor }))
      else cancel()
    }
    ws.onmessage = (event) => {
      if (ws !== socket) return
      try {
        const m = JSON.parse(event.data)
        if (m.type === 'joined' && valid(m.code) && !code) {
          if (!pending()) return cancel()
          panel.removeEventListener('close', cancel)
          clearTimeout(timeout)
          code = m.code
          buttonNode.setAttribute('aria-pressed', 'true')
          for (const friend of m.peers) peer(friend)
          tick(performance.now())
          open()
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
      panel.removeEventListener('close', cancel)
      const visible = code ? panel.open && roster?.isConnected : pending()
      const text = event.code === 1008 ? 'This party is full or has ended.' : 'Party disconnected. Try again.'
      clear()
      if (visible) {
        open(invitation, nickname)
        message(text)
      } else notify(text, 'party')
    }
  }
  function party() {
    screen('Your party')
    const field = el('input')
    field.value = code
    field.readOnly = true
    field.setAttribute('aria-label', 'Your party code')
    field.onclick = () => field.select()
    const copy = button('Copy invite link', async () => {
      try {
        await navigator.clipboard.writeText(location.origin + '/#party=' + code)
        if (field.isConnected && $('panel').open) message('Invite link copied.', true)
      } catch {
        if (!field.isConnected || !$('panel').open) return
        field.select()
        message('Copy the selected code and send it to your friends.')
      }
    })
    const pair = el('div', 'party-invite')
    pair.append(field, copy)
    memberCount = el('h2')
    roster = el('div', 'settings-list party-members')
    content.append(
      el(
        'p',
        '',
        'Share this invite privately. Anyone with the link or code can join until everyone leaves.',
      ),
      pair,
      memberCount,
      roster,
    )
    $('panelActions').append(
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
  }
  function open(prefill, display = player.profile.name) {
    if (code) return party()
    if (socket) return
    const joining = prefill !== undefined && prefill !== null
    const form = el('form', 'party-setup')
    const name = el('input')
    name.value = display
    name.maxLength = 24
    name.autocomplete = 'nickname'
    name.required = true
    const label = el('label', 'field', 'Your party name')
    label.append(name)
    screen(joining ? 'Join a party' : 'Travel together', joining ? () => open(undefined, name.value) : null)
    if (!joining)
      content.append(
        el(
          'p',
          '',
          'See your friends in the world and follow them through doors. Each game runs separately.',
        ),
      )
    const field = el('input')
    if (joining) {
      field.spellcheck = false
      field.autocomplete = 'off'
      field.value = prefill
      field.required = true
      field.setAttribute('aria-label', 'Party code')
      const input = el('label', 'field', 'Invite link or party code')
      input.append(field)
      form.append(input)
    }
    const details = el('details', 'party-sharing')
    details.append(
      el('summary', '', 'How sharing works'),
      el(
        'p',
        '',
        'The party and ' +
          new URL(player.provider.issuer).host +
          ' can see your party name, color, game address and position until you leave. Names aren’t verified.',
      ),
    )
    form.append(
      label,
      el('p', '', 'Members will see your name, color and location while you’re in the party.'),
      details,
    )
    form.append(el('button', 'primary', joining ? 'Join party' : 'Start a party'))
    form.onsubmit = (event) => {
      event.preventDefault()
      const invitation = joining ? inviteCode(field.value.trim()) : undefined
      if (joining && !invitation) {
        field.focus()
        return message('Paste a Door invite from this site or enter its 16-character code.')
      }
      connect(invitation, name.value.trim())
    }
    content.append(form)
    if (!joining) content.append(button('Join with an invite', () => open('', name.value), 'subtle'))
  }
  return { open, tick, clear, invite }
}
