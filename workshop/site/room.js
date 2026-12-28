// A private playtest has no browser session, outgoing doors or remote assets.
// Feed the exact selected layout to the same renderer and simulation as the game.
import { startMarket } from '../../examples/market/play/engine.js'
import { localSign } from '../../examples/market/play/art.js'
import { checkPlot } from '../../sdk/plot.js'
import { clamp, wrap } from '../../sdk/geometry.js'
import kit from '../../examples/market/kit.json' with { type: 'json' }
import { plan, facing } from '../../examples/market/plan.js'

const $ = (id) => document.getElementById(id)
const canvas = document.querySelector('canvas')
const touch = matchMedia('(pointer:coarse),(max-width:640px)')
function play() {
  const { name, layout, sign, kit: custom } = JSON.parse($('district').textContent)
  const rules = { ...(custom || kit), revision: layout.base }
  const result = checkPlot(rules, layout)
  if (!result.ok) throw Error('Invalid layout.')
  const keys = new Set()
  const stick = $('stick')
  const thumb = stick.firstElementChild
  let drag, analog, reset
  const { start, live, front, rear } = plan(rules)
  const pose = { ...start, y: 1.6, yaw: 0, pitch: 0, fov: 62 }
  if (custom) {
    pose.z = rules.entry[1] * 2
    pose.yaw = facing(result.route)
  }
  const door = {
    pose: { ...pose },
    active: true,
    visible: true,
    action: false,
    axes: { forward: 0, side: 0 },
    ready() {},
    on(name, fn) {
      if (name === 'reset') reset = fn
    },
    open: () => false,
    hasView: () => false,
    collect: async () => {},
    present(p, stats, action) {
      door.pose = p
      const score = stats.split(' · ').at(-1)
      if ($('score').textContent !== score) {
        $('score').textContent = score
        $('again').hidden = score !== '3/3 gems'
        $('title').hidden = !$('again').hidden
      }
      $('turn').hidden = !(
        live &&
        ((Math.abs(p.x - front.x) < 1.6 && p.z < front.z + 2.2 && Math.cos(p.yaw) > 0.45) ||
          (Math.abs(p.x - rear.x) < 1.6 && p.z > rear.z - 1 && Math.cos(p.yaw) < -0.45))
      )
      const festival = action === 'Calm'
      if ($('lights').getAttribute('aria-pressed') !== String(festival)) {
        $('lights').setAttribute('aria-pressed', String(festival))
        tips()
      }
      $('status').hidden = true
      $('hud').hidden = false
    },
  }
  $('title').textContent = name
  document.title = name + ' · Door'
  function tips() {
    const light = $('lights').getAttribute('aria-pressed') === 'true' ? 'Calm' : 'Festival'
    $('lights').textContent = light + (touch.matches ? '' : ' · E')
    $('help').textContent = touch.matches
      ? 'Stick to move · Drag to look'
      : 'WASD to walk · Drag to look · T to turn'
  }
  tips()
  touch.onchange = tips
  function movement() {
    const held = (a, b) => Number(keys.has(a) || keys.has(b))
    door.axes.forward = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown') - (analog?.y || 0)
    door.axes.side = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + (analog?.x || 0)
  }
  function key(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || !/^(Key[WASDTE]|Arrow(Left|Right|Up|Down))$/.test(e.code))
      return
    e.preventDefault()
    if (e.type === 'keydown') {
      keys.add(e.code)
      if (!e.repeat && e.code === 'KeyE') door.action = true
      if (!e.repeat && e.code === 'KeyT') door.pose.yaw = wrap(door.pose.yaw + Math.PI)
    } else keys.delete(e.code)
    movement()
  }
  window.onkeydown = window.onkeyup = key
  $('lights').onclick = () => {
    door.action = true
    canvas.focus()
  }
  $('turn').onclick = () => {
    door.pose.yaw = wrap(door.pose.yaw + Math.PI)
    canvas.focus()
  }
  $('again').onclick = () => {
    keys.clear()
    movement()
    reset()
    door.pose = { ...pose }
    canvas.focus()
  }
  canvas.onpointerdown = (e) => {
    if (drag) return
    canvas.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
  }
  canvas.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return
    door.pose.yaw = wrap(door.pose.yaw - (e.clientX - drag.x) * 0.005)
    door.pose.pitch = clamp(door.pose.pitch - (e.clientY - drag.y) * 0.005, -1.2, 1.2)
    drag.x = e.clientX
    drag.y = e.clientY
  }
  canvas.onlostpointercapture = () => {
    drag = null
  }
  function move(e) {
    if (!stick.hasPointerCapture(e.pointerId)) return
    const r = stick.getBoundingClientRect()
    let x = e.clientX - r.x - r.width / 2,
      y = e.clientY - r.y - r.height / 2
    const size = Math.max(28, Math.hypot(x, y))
    analog = { x: x / size, y: y / size }
    thumb.style.transform = 'translate(' + analog.x * 28 + 'px,' + analog.y * 28 + 'px)'
    movement()
  }
  stick.onpointerdown = (e) => {
    stick.setPointerCapture(e.pointerId)
    move(e)
  }
  stick.onpointermove = move
  stick.onlostpointercapture = () => {
    analog = null
    thumb.style.transform = ''
    movement()
  }
  window.onblur = () => {
    keys.clear()
    drag = null
    stick.onlostpointercapture()
  }
  startMarket(
    door,
    canvas,
    { kit: rules, layout, revision: rules.revision, ...result },
    sign ? localSign(sign) : null,
    true,
  )
  canvas.focus()
}
function failed() {
  $('status').textContent = '3D play needs WebGL 2. Return to the editor to check the walking route.'
  $('status').hidden = false
  $('hud').hidden = true
}
canvas.addEventListener('webglcontextlost', failed)
try {
  play()
} catch {
  failed()
}
