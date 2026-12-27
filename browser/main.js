import './style.css'
import { Navigation } from './navigation.js'
import { address } from './manifest.js'
import { Player } from './player.js'
import { controls } from './controls.js'
import { $, el, button, icon, symbols } from './icons.js'

if (window !== window.top) throw Error('Open the browser directly.')
const settings = await fetch('./client.json', { cache: 'no-store' }).then((r) => r.json())
const player = new Player()
const panel = $('panel'),
  content = $('content')
const input = controls($('look'), $('stick'), trigger)
let arrivalTimer, noticeTimer, loadTimer
const ui = {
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
  },
  arrival(peer, walk) {
    $('loading').hidden = true
    if (panel.open) close()
    document.title = peer.name + ' · Door'
    $('title').textContent = peer.name
    $('origin').textContent = new URL(peer.origin).host
    $('location').title = nav.href
    $('engine').textContent = peer.engine
    $('movement').textContent = peer.movement
    $('back').disabled = nav.index <= 0
    $('forward').disabled = nav.index >= nav.maxIndex
    $('action').hidden = !peer.action
    $('action').lastElementChild.textContent = peer.action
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
  },
  update(peer, gate) {
    const open = gate?.peer?.painted && gate.peer.phase === 'preview'
    const text = gate
      ? gate.error
        ? 'Door offline · Retry'
        : open
          ? gate.peer.name
          : 'Opening ' + gate.name + '…'
      : ''
    if ($('destination').textContent !== text) {
      $('destination').hidden = !text
      $('destination').title = gate?.error || gate?.href || ''
      $('destination').replaceChildren(icon('home'), document.createTextNode(text))
    }
    if ($('stats').textContent !== peer.stats) $('stats').textContent = peer.stats
    if ($('inspect').getAttribute('aria-pressed') !== String(nav.inspect))
      $('inspect').setAttribute('aria-pressed', String(nav.inspect))
  },
}
const nav = new Navigation({ settings, player, stage: $('worlds'), controls: input, ui })
function close() {
  if (panel.open) panel.close()
  input.release()
}
function show(title) {
  input.release()
  $('panelTitle').textContent = title
  content.replaceChildren()
  $('message').hidden = true
  if (!panel.open) panel.showModal()
  panel.scrollTop = 0
}
function message(text) {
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
  $('passport').title = player.profile.name + ' · Player and permissions (P)'
  $('count').textContent = String(player.bag.length)
  $('favorite').setAttribute('aria-pressed', String(player.data.stars.some((b) => b.href === nav.href)))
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
  field.value = nav.href || ''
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
  if (innerWidth > 660) {
    field.focus()
    field.select()
  }
}
async function share() {
  if (!nav.href) return
  try {
    await navigator.clipboard.writeText(nav.href)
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
  if (!player.bag.length)
    content.append(
      el('p', '', 'Find the star in Sky Garden, try blueprint mode on the coast, or finish a race.'),
    )
  for (const i of [...player.bag].reverse())
    content.append(row(i.name, new URL(i.world).host + (i.verified ? ' · Verified by issuer' : ''), i.icon))
}
function passport() {
  show('Your traveler')
  const form = el('form')
  const line = el('div', 'line')
  const name = el('input'),
    color = el('input')
  name.value = player.profile.name
  name.maxLength = 24
  name.required = true
  color.type = 'color'
  color.value = player.profile.color
  name.setAttribute('aria-label', 'Display name')
  color.setAttribute('aria-label', 'Player color')
  line.append(name, color)
  form.onsubmit = (e) => {
    e.preventDefault()
    player.data.name = name.value.trim() || 'Traveler'
    player.data.color = color.value
    player.changes()
    close()
    notify('Traveler saved on this device')
  }
  form.append(line, el('button', 'primary', 'Save on this device'))
  content.append(
    form,
    el('p', '', 'You’re exploring as a guest. Your keepsakes and bookmarks stay in this browser.'),
  )
  if (nav.current)
    content.append(row('Game access', nav.current.origin, 'key', () => player.authorize(nav.current)))
}
const labels = {
  profile: 'Display name and color',
  saves: 'Save progress in this game',
  inventory: 'Read items from other games',
  souvenirs: 'Add keepsakes to your bag',
  scores: 'Post and read high scores',
}
player.authorize = (peer) =>
  new Promise((resolve) => {
    show('Game access')
    content.append(el('p', '', 'Only grant permissions to games you trust.'), el('code', '', peer.origin))
    const allowed = player.permitted(peer.origin)
    for (const s of peer.permissions) {
      if (!Object.hasOwn(labels, s)) continue
      const input = el('input')
      input.type = 'checkbox'
      input.checked = allowed.includes(s)
      input.value = s
      const label = el('label', 'row')
      label.append(input, document.createTextNode(labels[s]))
      content.append(label)
    }
    content.append(
      button('Save permissions', () => {
        player.setPermissions(
          peer.origin,
          [...content.querySelectorAll(':checked')].map((i) => i.value),
        )
        close()
        resolve(player.view(peer))
      }),
    )
    panel.addEventListener('close', () => resolve(null), { once: true })
  })
function help() {
  show('How to travel')
  const grid = el('div', 'dl')
  for (const [key, hint] of [
    ['W A S D', 'Move or steer'],
    ['Drag', 'Look around'],
    ['T', 'Turn around'],
    ['Space / Shift', 'Rise or descend in Sky Garden'],
    ['E', nav.current?.action || 'Use this game’s action'],
    ['V', nav.current?.inspect || 'Inspect'],
    ['L / Esc', 'Explore worlds and bookmarks'],
    ['B / P', 'Open inventory or profile'],
    ['R / F', 'Restart here or toggle full screen'],
  ]) {
    grid.append(el('kbd', '', key), el('span', '', hint))
  }
  content.append(grid)
  if (nav.current) {
    content.append(el('h2', '', 'Connected game'), el('code', '', nav.current.runtime))
    for (const d of nav.gates) {
      const link = row(
        d.name,
        d.error || d.href || 'Arrival only',
        'home',
        d.href ? () => nav.go(d.href) : null,
      )
      content.append(link)
    }
  }
}
function trigger(id) {
  if (id === 'help') return help()
  if (id === 'home') return nav.go(settings.home)
  if (id === 'location') return locationPanel()
  if (id === 'passport') return passport()
  if (id === 'bag') return inventory()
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
  if (id === 'action') nav.action = true
  if (id === 'turn') {
    nav.pose.yaw += Math.PI
    nav.pose.pitch = 0
  }
  if (id === 'inspect') nav.inspect = !nav.inspect
  if (id === 'reset') nav.go(peer.canonical, { reset: true, replace: true })
}

symbols()
for (const b of document.querySelectorAll('header button,footer button')) b.onclick = () => trigger(b.id)
$('fullscreen').hidden = !document.fullscreenEnabled
$('close').onclick = close
$('destination').onclick = () => {
  const gate = nav.near
  if (!gate) return
  if (gate.error) delete gate.error
  else help()
}
$('escapeLoad').onclick = locationPanel
panel.onclick = (e) => {
  if (e.target === panel) {
    const r = panel.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
  }
}
panel.onclose = () => document.activeElement?.blur()
refreshPlayer()
nav.start()
