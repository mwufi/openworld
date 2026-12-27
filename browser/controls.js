import { clamp } from '../sdk/geometry.js'
export function controls(view, stick, trigger) {
  const keys = new Set()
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
    drag = null
  function release() {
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
    if (!movement.includes(e.code) && !commands[e.code] && e.code !== 'Escape') return
    if (e.code === 'Space' && e.target.matches('button:focus-visible')) return
    e.preventDefault()
    if (e.repeat) return
    keys.add(e.code)
    if (commands[e.code]) trigger(commands[e.code])
    if (e.code === 'Escape') trigger('location')
  }
  window.addEventListener('keydown', keydown)
  window.addEventListener('keyup', (e) => keys.delete(e.code))
  window.addEventListener('blur', release)
  view.onpointerdown = (e) => {
    if (drag) return
    document.activeElement?.blur()
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId }
    view.setPointerCapture(e.pointerId)
  }
  view.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return
    const k = 3.2 / Math.max(400, innerWidth)
    yaw -= (e.clientX - drag.x) * k
    pitch -= (e.clientY - drag.y) * k
    drag.x = e.clientX
    drag.y = e.clientY
  }
  view.onlostpointercapture = () => (drag = null)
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
    }
    b.onlostpointercapture = () => keys.delete(b.dataset.key)
  }
  const held = (k) => Number(keys.has(k))
  function sample(dt, stop) {
    if (stop) {
      release()
      return { forward: 0, side: 0, lift: 0, yaw: 0, pitch: 0 }
    }
    const forward = held('KeyW') - held('KeyS') + held('ArrowUp') - held('ArrowDown') - dy
    const side = held('KeyD') - held('KeyA') + dx
    const norm = Math.max(1, Math.hypot(forward, side))
    const out = {
      forward: forward / norm,
      side: side / norm,
      lift: held('Space') - Math.max(held('ShiftLeft'), held('ShiftRight')),
      yaw: clamp(yaw + (held('ArrowLeft') - held('ArrowRight')) * dt * 1.95, -Math.PI, Math.PI),
      pitch,
    }
    yaw = pitch = 0
    return out
  }
  return { sample, release }
}
