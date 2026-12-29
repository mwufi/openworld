import { clamp } from '../sdk/geometry.js'
import { granted, keyName } from './actions.js'

// Radians for each pixel of captured mouse movement.
const turn = 0.0022
export function controls(view, stick, trigger) {
  const keys = new Set(),
    // A tap can start and end between two samples. Keep it for one.
    taps = new Set(),
    pad = document.querySelector('#actions'),
    prompt = document.querySelector('#capture')
  const commands = {
    KeyT: 'turn',
    KeyR: 'reset',
    KeyE: 'action',
    KeyV: 'inspect',
    KeyL: 'location',
    KeyF: 'fullscreen',
    KeyP: 'passport',
    KeyB: 'bag',
    KeyH: 'help',
    KeyI: 'performance',
    KeyM: 'party',
  }
  const movement = [
    'KeyA',
    'KeyW',
    'KeyS',
    'KeyD',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Space',
    'ShiftLeft',
    'ShiftRight',
  ]
  let yaw = 0,
    pitch = 0,
    dx = 0,
    dy = 0,
    drag = null,
    // What the current game asked for, or null for movement and look only.
    asked = null,
    bound = new Map(),
    pointer = null,
    finger = null,
    mouse = { buttons: 0, x: 0, y: 0 }
  // Which inputs hold an action down, and how often each was pressed this visit.
  // A game can skip a message and still notice that a count went up.
  const down = new Map()
  let presses = {}
  const locked = () => document.pointerLockElement === view
  function press(source, action) {
    if (!action) return
    down.set(source, action.id)
    presses[action.id] = (presses[action.id] || 0) + 1
  }
  function letGo() {
    down.clear()
    finger = null
  }
  // Called on arrival and when a game changes its request. Whatever the player
  // was holding has to be pressed again.
  function configure(controls, arriving) {
    asked = controls
    if (arriving) presses = {}
    bound = new Map(controls?.actions.map((a) => [a.bind, a]))
    letGo()
    pointer = null
    if (controls?.pointer !== 'drag') drag = null
    for (const code of bound.keys()) keys.delete(code)
    if (locked() && controls?.pointer !== 'lock') document.exitPointerLock()
    view.dataset.pointer = controls?.pointer || 'drag'
    pad.replaceChildren(...(controls?.actions || []).map(actionButton))
  }
  function actionButton(action) {
    const b = document.createElement('button'),
      key = document.createElement('kbd'),
      source = 'button:' + action.id
    b.dataset.action = action.id
    key.textContent = keyName(action.bind)
    b.append(key, action.label)
    b.onpointerdown = (e) => {
      b.setPointerCapture(e.pointerId)
      press(source, action)
    }
    b.onlostpointercapture = () => down.delete(source)
    return b
  }
  function release() {
    letGo()
    if (locked()) document.exitPointerLock()
    taps.clear()
    keys.clear()
    yaw = pitch = dx = dy = 0
    drag = null
    stick.firstElementChild.style.transform = ''
  }
  function keydown(e) {
    if (
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      document.querySelector('dialog[open]') ||
      e.target.matches('input,textarea,select,[contenteditable]')
    )
      return
    const action = bound.get(e.code)
    if (action && !(e.code === 'Space' && e.target.matches('button:focus-visible'))) {
      e.preventDefault()
      if (!e.repeat) press(e.code, action)
      return
    }
    if (!movement.includes(e.code) && !commands[e.code] && e.code !== 'Escape') return
    if (e.code === 'Space' && e.target.matches('button:focus-visible')) return
    e.preventDefault()
    if (e.repeat) return
    keys.add(e.code)
    taps.add(e.code)
    if (commands[e.code]) trigger(commands[e.code])
    if (e.code === 'Escape') trigger('location')
  }
  window.addEventListener('keydown', keydown)
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code)
    down.delete(e.code)
  })
  window.addEventListener('blur', release)
  document.addEventListener('pointerlockchange', () => {
    if (locked()) {
      if (asked?.pointer !== 'lock') document.exitPointerLock()
    } else for (const button of ['primary', 'secondary']) down.delete(button)
  })
  // Pressing a second mouse button arrives as a move, so compare the buttons
  // on every event. Follow them everywhere to notice a release over a menu.
  function follow(e) {
    if (e.pointerType !== 'mouse') return
    const now = e.buttons,
      was = mouse.buttons
    const here = e.target === view && (asked?.pointer !== 'lock' || locked())
    for (const [bit, button] of [
      [1, 'primary'],
      [2, 'secondary'],
    ]) {
      if (was & bit & ~now) down.delete(button)
      if (now & bit & ~was && here) press(button, bound.get(button))
    }
    if (asked?.pointer === 'cursor' && e.target === view) {
      point(e)
      if (was & now & 2 && !bound.has('secondary')) look(e, mouse)
    }
    mouse = { buttons: now, x: e.clientX, y: e.clientY }
  }
  for (const type of ['pointerdown', 'pointermove', 'pointerup']) window.addEventListener(type, follow, true)
  function point(e) {
    pointer = { x: clamp(e.clientX / innerWidth, 0, 1), y: clamp(e.clientY / innerHeight, 0, 1) }
  }
  function look(e, from) {
    const k = 3.2 / Math.max(400, innerWidth)
    yaw -= (e.clientX - from.x) * k
    pitch -= (e.clientY - from.y) * k
  }
  // The right button belongs to a game that asked for controls.
  view.addEventListener('contextmenu', (e) => asked && e.preventDefault())
  view.onpointerleave = (e) => {
    if (e.pointerType === 'mouse') pointer = null
  }
  view.onpointerdown = (e) => {
    const isMouse = e.pointerType === 'mouse'
    if (asked?.pointer === 'lock' && isMouse) {
      document.activeElement?.blur()
      // The browser can refuse just after Esc. The prompt stays for another try.
      if (!locked()) Promise.resolve(view.requestPointerLock()).catch(() => {})
      return
    }
    if (asked?.pointer === 'cursor' && (isMouse || finger === null)) {
      document.activeElement?.blur()
      view.setPointerCapture(e.pointerId)
      if (isMouse) return
      finger = e.pointerId
      point(e)
      press('finger', bound.get('primary'))
      return
    }
    if (drag) return
    document.activeElement?.blur()
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId }
    view.setPointerCapture(e.pointerId)
  }
  view.onpointermove = (e) => {
    if (locked()) {
      yaw -= e.movementX * turn
      pitch -= e.movementY * turn
      return
    }
    if (finger === e.pointerId) return point(e)
    if (drag?.id !== e.pointerId) return
    look(e, drag)
    drag.x = e.clientX
    drag.y = e.clientY
  }
  view.onlostpointercapture = (e) => {
    if (finger === e.pointerId) {
      finger = null
      down.delete('finger')
    } else if (drag?.id === e.pointerId) drag = null
  }
  const move = (e) => {
    if (!stick.hasPointerCapture(e.pointerId)) return
    const r = stick.getBoundingClientRect(),
      radius = r.width / 3
    const x = e.clientX - r.left - r.width / 2,
      y = e.clientY - r.top - r.height / 2
    const scale = Math.max(Math.hypot(x, y), radius)
    dx = x / scale
    dy = y / scale
    stick.firstElementChild.style.transform = 'translate(' + dx * radius + 'px,' + dy * radius + 'px)'
  }
  stick.onpointerdown = (e) => {
    stick.setPointerCapture(e.pointerId)
    move(e)
  }
  stick.onpointermove = move
  stick.onlostpointercapture = () => {
    dx = dy = 0
    stick.firstElementChild.style.transform = ''
  }
  for (const b of document.querySelectorAll('[data-key]')) {
    b.onpointerdown = (e) => {
      b.setPointerCapture(e.pointerId)
      keys.add(b.dataset.key)
      taps.add(b.dataset.key)
    }
    b.onlostpointercapture = () => keys.delete(b.dataset.key)
  }
  const held = (k) => Number(keys.has(k) || taps.has(k))
  // Only a game that asked for controls hears about them.
  function actions() {
    if (!asked) return {}
    const mode = asked.pointer
    const at = mode === 'lock' ? { x: 0.5, y: 0.5 } : mode === 'cursor' ? pointer : null
    return {
      controls: granted(asked),
      held: [...new Set(down.values())],
      presses: Object.fromEntries(asked.actions.map(({ id }) => [id, presses[id] || 0])),
      pointer: at && { ...at, locked: locked() },
    }
  }
  function sample(dt, stop) {
    if (stop) release()
    const waiting = !stop && asked?.pointer === 'lock' && !locked()
    if (prompt.hidden === waiting) prompt.hidden = !waiting
    if (stop) return { forward: 0, side: 0, lift: 0, yaw: 0, pitch: 0, ...actions() }
    const forward = held('KeyW') - held('KeyS') + held('ArrowUp') - held('ArrowDown') - dy
    const side = held('KeyD') - held('KeyA') + dx
    const norm = Math.max(1, Math.hypot(forward, side))
    const out = {
      forward: forward / norm,
      side: side / norm,
      lift: held('Space') - Math.max(held('ShiftLeft'), held('ShiftRight')),
      yaw: clamp(yaw + (held('ArrowLeft') - held('ArrowRight')) * dt * 1.95, -Math.PI, Math.PI),
      pitch,
      ...actions(),
    }
    yaw = pitch = 0
    taps.clear()
    return out
  }
  return { sample, release, configure }
}
