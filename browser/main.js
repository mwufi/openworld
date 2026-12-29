import './style.css'
import { Navigation } from './navigation.js'
import { address, webAddress } from './manifest.js'
import { publicEntrance } from '../sdk/links.js'
import { previewBox } from './media.js'
import { Traveler } from './account.js'
import { keepsakes } from './keepsakes.js'
import { partyUI } from './party.js'
import { passportUI } from './passport.js'
import { controls } from './controls.js'
import { keyName } from './actions.js'
import { $, el, button, icon, symbols } from './icons.js'

if (window !== window.top) throw Error('Open the browser directly.')
const settings = await fetch('./client.json', { cache: 'no-store' }).then((r) => r.json())
// A static guest game can move between domains or subdirectories unchanged.
if (settings.site === true && settings.api === null && settings.home === './') {
  settings.home = new URL('./', location.href).href
  for (const world of settings.worlds) if (world.href === './') world.href = settings.home
}
const player = new Traveler(settings)
addEventListener('storage', ({ key }) => player.refreshGuestAccess(key))
const panel = $('panel'),
  content = $('content')
const input = controls($('look'), $('stick'), trigger)
let arrivalTimer, noticeTimer, loadTimer
let preview
const meter = $('perf')
let frames = 0,
  frameStart = 0
function measure(now) {
  if (meter.hidden) return
  if (!frameStart) frameStart = now
  else frames++
  const elapsed = now - frameStart
  if (elapsed < 500) return
  const previews = [...nav.peers.values()].filter((p) => p.phase === 'preview' && p.shown).length
  $('fps').textContent = Math.round((frames * 1000) / elapsed) + ' fps'
  $('cost').textContent =
    (elapsed / frames).toFixed(1) +
    ' ms · ' +
    (nav.occluded ? 'Through door' : previews ? previews + ' live' : 'Solo')
  frameStart = now
  frames = 0
}
document.addEventListener('visibilitychange', () => (frames = frameStart = 0))

function externalLink(href) {
  const link = el('a', 'link primary', 'Open in a new tab')
  link.href = webAddress(href).href
  link.target = '_blank'
  link.rel = 'noreferrer noopener'
  link.onclick = close
  return link
}
// The single E action is the fallback for a game that names its own.
const named = (peer) => peer?.controls?.actions || []
const actionLabel = (peer) => (named(peer).length ? '' : peer.action)
const ui = {
  unsupported(href, error) {
    $('loading').hidden = true
    const { info } = error
    show(info.name)
    content.append(el('code', '', new URL(href).host))
    if (info.media) {
      preview = new AbortController()
      content.append(previewBox(info, preview.signal))
    }
    content.append(el('p', '', error.message + ' This browser can’t provide it right now.'))
    if (nav.current) content.append(button('Stay in ' + nav.current.name, close))
    else if (settings.lightweight && info.canonical !== settings.lightweight.href)
      content.append(button('Play ' + settings.lightweight.name, () => nav.go(settings.lightweight.href)))
    content.append(button('Explore other worlds', locationPanel, 'subtle'))
  },
  external(gate) {
    if (panel.open) close()
    show('Open ' + new URL(gate.href).host + '?')
    content.append(
      el(
        'p',
        '',
        'This door opens a website or its installed app. Your game stays here. Door won’t send your profile or a sign-in ticket.',
      ),
      el('code', '', gate.href),
      externalLink(gate.href),
      button('Stay here', close, 'subtle'),
    )
  },
  loading(url) {
    $('loading').hidden = false
    $('loading').querySelector('small').textContent = String(url).slice(0, 160)
    $('escapeLoad').hidden = true
    clearTimeout(loadTimer)
    loadTimer = setTimeout(() => ($('escapeLoad').hidden = false), 5000)
    close()
  },
  paused: () => panel.open,
  failure(url, error) {
    $('loading').hidden = true
    show('Couldn’t open this world')
    content.append(
      el('code', '', url),
      el('p', '', error),
      button('Try again', () => nav.go(url)),
      button('Other worlds', locationPanel, 'subtle'),
    )
    try {
      content.append(externalLink(url))
    } catch {}
  },
  arrival(peer, walk) {
    $('loading').hidden = true
    if (panel.open) close()
    document.title = peer.name + ' · Door'
    $('title').textContent = peer.name
    $('origin').textContent = new URL(peer.origin).host
    $('location').title = publicEntrance(nav.href)
    $('engine').textContent = peer.engine
    $('movement').textContent = peer.movement
    $('back').disabled = nav.index <= 0
    $('forward').disabled = nav.index >= nav.maxIndex
    const label = actionLabel(peer)
    $('action').hidden = !label
    $('action').lastElementChild.textContent = label
    $('inspect').hidden = !peer.inspect
    $('inspect').title = peer.inspect + ' (V)'
    document.body.classList.toggle('flying', peer.flight)
    document.documentElement.style.setProperty('--tint', peer.color)
    clearTimeout(arrivalTimer)
    const msg = peer.hint
    $('arrival').textContent = msg
    $('arrival').hidden = !msg
    arrivalTimer = setTimeout(() => ($('arrival').hidden = true), walk ? 2900 : 4700)
    refreshPlayer()
    passport.arrived(peer)
  },
  update(peer, gate, now) {
    measure(now)
    party.tick?.(now)
    const open = gate?.peer?.painted && gate.peer.phase === 'preview'
    const text = gate
      ? gate.mode === 'link'
        ? gate.name + ' ↗'
        : gate.unsupported
          ? gate.unsupported.info.name + (gate.unsupported.info.media ? ' · Preview' : ' · Requirements')
          : gate.error
            ? 'Door offline · Retry'
            : open
              ? gate.peer.name
              : 'Opening ' + gate.name + '…'
      : ''
    if ($('destination').textContent !== text) {
      $('destination').hidden = !text
      $('destination').title = gate?.error || gate?.href || ''
      $('destination').replaceChildren(
        icon(gate?.mode === 'link' ? 'link' : 'home'),
        document.createTextNode(text),
      )
    }
    const label = actionLabel(peer)
    if ($('action').lastElementChild.textContent !== label) {
      $('action').hidden = !label
      $('action').lastElementChild.textContent = label
    }
    if ($('stats').textContent !== peer.stats) $('stats').textContent = peer.stats
    if ($('inspect').getAttribute('aria-pressed') !== String(nav.inspect))
      $('inspect').setAttribute('aria-pressed', String(nav.inspect))
  },
}
const nav = new Navigation({ settings, player, stage: $('worlds'), controls: input, ui })
function close() {
  preview?.abort()
  if (panel.open) panel.close()
  input.release()
}
function show(title, back) {
  preview?.abort()
  player.externalAccess = null
  input.release()
  delete panel.dataset.view
  $('panelBack').hidden = !back
  $('panelBack').onclick = back || null
  $('panelTitle').textContent = title
  content.replaceChildren()
  $('panelActions').replaceChildren()
  $('message').hidden = true
  if (!panel.open) panel.showModal()
  panel.scrollTop = content.scrollTop = 0
  $('panelTitle').focus({ preventScroll: true })
}
function message(text, success = false) {
  $('message').classList.toggle('success', success)
  $('message').textContent = text
  $('message').hidden = false
}
function notify(text, name = 'check') {
  clearTimeout(noticeTimer)
  $('toast').replaceChildren(icon(name), document.createTextNode(text))
  $('toast').hidden = false
  noticeTimer = setTimeout(() => ($('toast').hidden = true), 2600)
}
function row(title, subtitle, symbol, fn) {
  const node = fn ? button('', fn, 'row') : el('div', 'row')
  const text = el('div')
  text.append(el('b', '', title))
  if (subtitle) text.append(el('small', '', subtitle))
  node.append(icon(symbol), text)
  if (fn) node.append(icon('forward'))
  return node
}
function refreshPlayer() {
  document.documentElement.style.setProperty('--avatar', player.profile.color)
  $('passport').title = player.profile.name + ' · Profile and permissions (P)'
  $('passport').classList.toggle('connected', !!player.identity)
  $('count').textContent = String(player.bag.length)
  const link = nav.href && publicEntrance(nav.href)
  $('favorite').setAttribute('aria-pressed', String(player.data.stars.some((b) => b.href === link)))
  if (nav.current) nav.current.send({ type: 'player', ...player.view(nav.current) })
}
player.listeners.add(refreshPlayer)
player.reward = (i) => notify(i.name + ' collected', i.icon)
function list(title, items) {
  if (!items.length) return
  content.append(el('h2', '', title))
  for (const item of items) {
    const link = row(item.name, new URL(item.href).host + new URL(item.href).hash, item.icon || 'globe', () =>
      nav.go(item.href),
    )
    if (item.color) link.style.setProperty('--tint', item.color)
    content.append(link)
  }
}
function locationPanel() {
  show('Explore worlds')
  const form = el('form', 'line')
  form.style.flexDirection = 'row'
  const field = el('input')
  field.type = 'url'
  field.id = 'address'
  field.required = true
  field.setAttribute('aria-label', 'Game URL')
  field.placeholder = 'Paste a game URL'
  field.value = nav.href ? publicEntrance(nav.href) : ''
  const submit = el('button', 'primary', 'Go')
  form.append(field, submit)
  form.onsubmit = (e) => {
    e.preventDefault()
    try {
      nav.go(address(field.value).href)
    } catch (error) {
      message(error.message)
    }
  }
  content.append(form)
  if (nav.current) {
    const buttons = el('div', 'line')
    buttons.append(
      button('Copy link', share, 'subtle'),
      button(
        $('favorite').ariaPressed === 'true' ? 'Remove bookmark' : 'Bookmark',
        () => {
          trigger('favorite')
          locationPanel()
        },
        'subtle',
      ),
    )
    content.append(buttons)
  }
  list('Worlds', settings.worlds)
  list('Bookmarks', player.data.stars)
  list('Recently visited', player.data.history.slice(1, 6))
  if (nav.current && getComputedStyle($('help').parentElement).display === 'none') {
    content.append(
      row('Controls and frame rate', 'How to travel', 'help', help),
      row('Restart here', nav.current.name, 'refresh', () => trigger('reset')),
    )
  }
  if (innerWidth > 660) {
    field.focus()
    field.select()
  }
}
async function share() {
  if (!nav.href) return
  try {
    await navigator.clipboard.writeText(publicEntrance(nav.href))
    if (panel.open) message('Game link copied.')
    else notify('Game link copied', 'link')
  } catch {
    locationPanel()
    $('address').focus()
    $('address').select()
    message('Copy this link to share your entrance.')
  }
}
function inventory() {
  show('Your keepsakes')
  player.externalAccess = () => panel.open && inventory()
  panel.dataset.view = 'player'
  const game = nav.current
  content.append(keepsakes(player, settings.worlds, game, () => passport.review(game, inventory)))
}
const party = partyUI({ enabled: settings.party !== false, nav, player, show, close, message, notify, row })
const passport = passportUI({ player, nav, settings, show, close, message, notify, row })
function help() {
  show('How to travel')
  const grid = el('div', 'dl')
  const actions = named(nav.current)
  const taken = new Set(actions.map((a) => keyName(a.bind)))
  const mode = nav.current?.controls?.pointer
  for (const [key, hint] of [
    ['W A S D', 'Move or steer'],
    [{ lock: 'Mouse', cursor: 'Right drag' }[mode] || 'Drag', 'Look around'],
    ...actions.map((a) => [keyName(a.bind), a.label]),
    ['T', 'Turn around'],
    ['Space / Shift', 'Rise or descend in Sky Garden'],
    ...(actions.length ? [] : [['E', nav.current?.action || 'Use this game’s action']]),
    ['V', nav.current?.inspect || 'Inspect'],
    ['L / Esc', 'Explore worlds and bookmarks'],
    ['I', 'Toggle frame rate'],
    ['B / P', 'Open keepsakes or profile'],
    ...(party.open ? [['M', 'Travel together']] : []),
    ...(!taken.has('R') ? [['R', 'Restart here']] : []),
    ...(!taken.has('F') ? [['F', 'Toggle full screen']] : []),
  ]) {
    grid.append(el('kbd', '', key), el('span', '', hint))
  }
  content.append(
    grid,
    button(
      meter.hidden ? 'Show frame rate' : 'Hide frame rate',
      () => {
        trigger('performance')
        close()
      },
      'subtle',
    ),
  )
  if (!settings.site) {
    const guide = externalLink(new URL('./docs/', location.href).href)
    guide.textContent = 'Build a door · Developer guide ↗'
    guide.className = 'link subtle'
    content.append(guide)
    if (settings.workshop) {
      const workshop = externalLink(settings.workshop)
      workshop.textContent = 'Build a district · Workshop ↗'
      workshop.className = 'link subtle'
      content.append(workshop)
    }
  }
  if (nav.current) {
    content.append(el('h2', '', 'Connected game'), el('code', '', nav.current.runtime))
    for (const d of nav.gates) {
      const link = row(
        d.name,
        d.error || d.href || 'Arrival only',
        'home',
        d.href ? () => (d.mode === 'link' ? ui.external(d) : nav.go(d.href)) : null,
      )
      content.append(link)
    }
  }
}
function trigger(id) {
  if (id === 'performance') {
    meter.hidden = !meter.hidden
    frames = frameStart = 0
    $('fps').textContent = 'Measuring…'
    $('cost').textContent = ''
    return
  }
  if (id === 'help') return help()
  if (id === 'home') return nav.go(settings.home)
  if (id === 'location') return locationPanel()
  if (id === 'passport') return passport.open()
  if (id === 'bag') return inventory()
  if (id === 'party') return party.open?.()
  if (id === 'back' && nav.index > 0) {
    nav.snapshot()
    return history.back()
  }
  if (id === 'forward' && nav.index < nav.maxIndex) {
    nav.snapshot()
    return history.forward()
  }
  if (id === 'fullscreen') {
    const change = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen()
    return change.catch(() => notify('Full screen is unavailable'))
  }
  const peer = nav.current
  if (!peer) return
  if (id === 'share') return share()
  if (id === 'favorite') player.bookmark(peer, nav.href)
  if (id === 'action' && !named(peer).length) nav.action = true
  if (id === 'turn') {
    nav.pose.yaw += Math.PI
    nav.pose.pitch = 0
  }
  if (id === 'inspect') {
    nav.inspect = !nav.inspect
    if (nav.inspect) $('arrival').hidden = true
  }
  if (id === 'reset') nav.go(peer.canonical, { reset: true, replace: true })
}

symbols()
for (const b of document.querySelectorAll('header button,footer button')) b.onclick = () => trigger(b.id)
$('fullscreen').hidden = !document.fullscreenEnabled
$('close').onclick = close
$('destination').onclick = () => {
  const gate = nav.near
  if (!gate) return
  if (gate.mode === 'link') ui.external(gate)
  else if (gate.unsupported) ui.unsupported(gate.href, gate.unsupported)
  else if (gate.error) delete gate.error
  else help()
}
$('escapeLoad').onclick = locationPanel
panel.addEventListener('close', () => {
  if (panel.open) return
  preview?.abort()
  if (!nav.current && !nav.busy && $('loading').hidden) locationPanel()
})
panel.onclick = (e) => {
  if (e.target === panel) {
    const r = panel.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
  }
}
player.notice = notify
await player.resume()
player.beforeProviderChange = party.clear
player.beforeSwitch = () => {
  close()
  party.clear?.()
  nav.disconnect()
}
player.afterSwitch = () => nav.go(nav.href || settings.home, { replace: true, restore: history.state?.door })
refreshPlayer()
await nav.start()
if (party.invite && nav.current) party.open(party.invite)
