import './style.css'
import { coast } from './coast.js'
import { spawn, aperture, walk } from './portal.js'
import { connect, destination, validExit } from './link.js'
import { createExhibit } from './css-exhibit.js'

const $ = (id) => document.getElementById(id)
const sky = $('sky'),
  street = $('coast'),
  info = $('info'),
  dialog = $('connection')
const keys = new Set()
const frame = spawn()
const exhibit = createExhibit()
const bundled = typeof window.bundledWorld === 'string'
let world,
  link,
  remote,
  remotePose,
  address,
  last = performance.now(),
  timer
let ready = false,
  visit = 1,
  status = '',
  stats = '',
  pendingAction = false,
  inspecting = false
let joyX = 0,
  joyY = 0,
  drag = null
const set = (id, value) => {
  if ($(id).textContent !== value) $(id).textContent = value
}
function hint(text, ms = 0) {
  clearTimeout(timer)
  set('feedback', text)
  if (ms) timer = setTimeout(() => set('feedback', ''), ms)
}
function setLink(state, message = '') {
  status = state
  $('link').dataset.status = state
  set('linkLabel', state === 'error' ? 'Reconnect' : state === 'loading' ? 'Connecting…' : 'World URL')
  set('issue', message)
  if (state === 'loading') hint('Opening the arch…')
  if (state === 'live') hint('')
  if (message) hint(message, 5000)
}
function home() {
  visit++
  const fov = frame.fov
  Object.assign(frame, spawn(), { fov })
  keys.clear()
  inspecting = pendingAction = false
  remotePose = null
  releaseStick()
  if (world.blueprint) world.toggleBlueprint()
  exhibit.clear()
  refresh()
}
function reset() {
  home()
  link?.send({ type: 'reset', visit })
  if (ready) hint('Back on the coast', 1300)
}
function turn() {
  frame.yaw += Math.PI
  frame.pitch = 0
}
function action() {
  if (frame.inside) pendingAction = true
  else world.toggleBlueprint()
  refresh()
}
function inspect() {
  inspecting = !inspecting
  if (inspecting && ready) hint('')
  refresh()
}
function refresh() {
  const inside = frame.inside
  document.body.classList.toggle('inside', inside)
  document.body.classList.toggle('inspecting', inspecting)
  document.body.classList.toggle('can-fly', inside && remote?.flight === true)
  set('name', inside ? remote.name : 'Azure Coast')
  set('engine', inside ? remote.engine : 'Three.js r' + world.stats.version)
  set('count', frame.hasStar ? '1 / 1' : '0 / 1')
  $('inventory').classList.toggle('full', frame.hasStar)
  $('compass').hidden = !inside
  for (const el of document.querySelectorAll('.action span')) {
    el.textContent = inside ? remote.action : world.blueprint ? 'Restore color' : 'Blueprint'
  }
  $('inspect').setAttribute('aria-pressed', String(inspecting))
}
function resize() {
  const width = innerWidth,
    height = innerHeight
  const scale = Math.min(devicePixelRatio, 1.55, Math.sqrt(2073600 / (width * height)))
  const w = Math.round(width * scale),
    h = Math.round(height * scale)
  world.resize(w, h)
  lastScene = null
  frame.fov = Math.min(96, Math.max(62, (360 / Math.PI) * Math.atan((0.46 * h) / w)))
  world.camera.fov = frame.fov
  world.camera.aspect = w / h
  world.camera.updateProjectionMatrix()
}
function pose() {
  const { x, y, z, yaw, pitch, fov } = frame
  return { x, y, z, yaw, pitch, fov }
}
function receive(data) {
  if (data.type === 'ready') {
    remote = data
    link.send({ type: 'preview', visit, pose: pose(), star: frame.hasStar })
    return
  }
  if (!remote || data.visit !== visit || data.inside !== frame.inside) return
  if (data.type === 'exit' && (!frame.inside || !validExit(data.pose))) {
    link.close()
    ready = false
    remote = null
    home()
    setLink('error', 'Invalid return from the destination. Reconnect to try again.')
    return
  }
  if (data.type === 'frame' && frame.inside && data.pose.z >= 0) return
  if (!ready) {
    ready = true
    setLink('live')
  }
  if (typeof data.stats === 'string') stats = data.stats.slice(0, 65)
  if (!frame.inside) return
  remotePose = data.pose
  const { x, y, z } = data.pose
  Object.assign(frame, { x, y, z })
  if (data.star === true && !frame.hasStar) {
    frame.hasStar = true
    hint('Star collected! Take it through the arch.', 2600)
    refresh()
  }
  if (data.type === 'exit') {
    visit++
    frame.inside = false
    frame.y = 1.6
    remotePose = null
    pendingAction = false
    hint(frame.hasStar ? 'Star brought home!' : 'Back on solid ground', 1800)
    refresh()
  } else if (z > -0.78 && y > 4.68 && !$('feedback').textContent) hint('Descend to reach the arch.', 1800)
}
function attach(url) {
  link?.close()
  address = url
  remote = null
  stats = ''
  ready = false
  home()
  $('address').value = url?.href || ''
  $('openGame').hidden = !url
  $('openGame').href = url?.href || ''
  set('otherOrigin', url?.origin || 'Bundled frame · offline')
  setLink('loading')
  link = connect(sky, url, receive, (message) => {
    ready = false
    remote = null
    if (frame.inside) home()
    setLink('error', message)
  })
}
function showLink() {
  keys.clear()
  dialog.showModal()
}
function select(url) {
  const here = new URL(location.href)
  if (url) here.searchParams.set('door', url.href)
  else here.searchParams.delete('door')
  if (/^https?:$/.test(here.protocol)) history.replaceState(null, '', here)
  dialog.close()
  attach(url)
}
function configure() {
  $('link').onclick = showLink
  dialog.addEventListener('close', () => {
    dialog.scrollTop = 0
  })
  $('bundled').hidden = !bundled
  $('bundled').onclick = () => select(null)
  $('settings').onsubmit = (e) => {
    e.preventDefault()
    try {
      select(destination($('address').value.trim(), location.origin))
    } catch (e) {
      set('issue', e.message)
    }
  }
  const value = new URLSearchParams(location.search).get('door') || import.meta.env.VITE_DOOR_URL
  if (value) {
    try {
      return attach(destination(value, location.origin))
    } catch (e) {
      setLink('error', e.message)
    }
  } else if (bundled) return attach(null)
  else setLink('idle')
  set('otherOrigin', 'Paste a game URL below')
  $('openGame').hidden = true
  refresh()
  showLink()
}
function diagnostics() {
  const { triangles, lines, version } = world.stats
  const values = world.blueprint
    ? 'EdgesGeometry · ' + lines.toLocaleString('en-US') + ' lines'
    : triangles.toLocaleString('en-US') + ' triangles'
  $('readout').hidden = frame.inside ? !stats : !world.blueprint
  set('readout', frame.inside ? stats : values)
  if (dialog.open) {
    set('homeEngine', 'Three.js r' + version + ' · Coast')
    set('homeOrigin', location.origin === 'null' ? 'Local document' : location.origin)
    set('homeStats', values)
    set('otherEngine', remote ? remote.engine + ' · ' + remote.name : 'No connection')
    set('otherStats', ready ? stats : status === 'loading' ? 'Waiting for the game…' : 'Arch closed')
  }
}
const held = (key) => Number(keys.has(key))
function tick(now) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
  last = now
  const stop = info.open || dialog.open || document.hidden || document.activeElement.tagName === 'INPUT'
  let side = stop ? 0 : held('KeyD') - held('KeyA') + joyX
  let forward = stop ? 0 : held('KeyW') - held('KeyS') + held('ArrowUp') - held('ArrowDown') - joyY
  const norm = Math.max(1, Math.hypot(side, forward))
  side /= norm
  forward /= norm
  if (!stop) frame.yaw += (held('ArrowLeft') - held('ArrowRight')) * dt * 1.95
  if (!frame.inside) {
    const c = Math.cos(frame.yaw),
      s = Math.sin(frame.yaw)
    frame.dx = (side * c - forward * s) * dt * 3.65
    frame.dz = (-forward * c - side * s) * dt * 3.65
    walk(frame, ready)
    if (frame.z < 0) {
      visit++
      frame.inside = true
      link.send({ type: 'enter', visit, pose: pose(), star: frame.hasStar })
      if (remote.flight) hint('You can fly here', 1600)
      refresh()
    } else if (remote) link.send({ type: 'preview', visit, pose: pose(), star: frame.hasStar })
  }
  if (frame.inside) {
    const lift = stop ? 0 : held('Space') - Math.max(held('ShiftLeft'), held('ShiftRight'))
    const { yaw, pitch, fov } = frame
    link.send({
      type: 'input',
      visit,
      forward,
      side,
      lift,
      yaw,
      pitch,
      fov,
      action: pendingAction,
      inspect: inspecting,
    })
    pendingAction = false
  }
  draw(now)
  requestAnimationFrame(tick)
}
let lastScene
function draw(now) {
  const { x, y, z, yaw, pitch } = remotePose || frame
  const camera = world.camera
  camera.position.set(x, y, z)
  camera.rotation.set(pitch, yaw, 0, 'YXZ')
  camera.updateMatrixWorld()
  const cut = ready || status === 'loading' ? aperture(camera) : null
  sky.style.opacity = ready ? '1' : '0.02'
  const [near, far] = frame.inside ? [sky, street] : [street, sky]
  near.style.zIndex = '0'
  near.style.clipPath = 'none'
  near.style.visibility = 'visible'
  far.style.zIndex = cut ? '1' : '-1'
  // Keep the iframe alive behind the opaque coast while connecting or off screen.
  far.style.visibility = far === sky || cut ? 'visible' : 'hidden'
  far.style.clipPath = cut || 'none'
  if (frame.inside) {
    $('compass').firstElementChild.style.transform = 'rotate(' + (yaw + Math.atan2(-x, z)) + 'rad)'
  }
  // Allow the destination to compile shaders without queuing expensive
  // coast draws while its camera is still. Never starve an embedded frame.
  const sceneKey = [x, y, z, yaw, pitch, camera.fov, camera.aspect, world.blueprint].join(',')
  if ((!frame.inside || cut) && (status !== 'loading' || lastScene !== sceneKey)) {
    world.render(now / 1000)
    lastScene = sceneKey
  }
  exhibit.draw(camera, !frame.inside && inspecting)
  diagnostics()
}
function start() {
  try {
    world = coast(street)
    resize()
    window.addEventListener('resize', resize)
    window.doorway = {
      get pose() {
        return { ...frame }
      },
      get diagnostics() {
        return {
          status,
          blueprint: world.blueprint,
          coast: world.stats,
          remote: remote?.engine,
          stats,
          inspecting,
          origin: address?.origin,
        }
      },
    }
    configure()
    requestAnimationFrame(tick)
  } catch (e) {
    console.error(e)
    hint('Couldn’t start the coast. Check WebGL 2 and reload.')
  }
}
const toggleScreen = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    hint('Full screen is unavailable in this browser.', 2500)
  }
}
if (!document.fullscreenEnabled) $('fullscreen').remove()
else $('fullscreen').onclick = toggleScreen
$('help').onclick = () => {
  keys.clear()
  info.showModal()
}
$('reset').onclick = reset
$('turn').onclick = turn
info.addEventListener('click', (e) => {
  if (e.target === info) info.close()
})
const controls = [
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyT',
  'KeyR',
  'KeyF',
  'KeyE',
  'KeyL',
  'KeyV',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'ShiftLeft',
  'ShiftRight',
]
window.addEventListener(
  'keydown',
  (e) => {
    if (
      info.open ||
      dialog.open ||
      e.target.tagName === 'INPUT' ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      !controls.includes(e.code)
    )
      return
    e.preventDefault()
    if (e.repeat) return
    keys.add(e.code)
    if (e.code === 'KeyL') showLink()
    if (e.code === 'KeyE') action()
    if (e.code === 'KeyV') inspect()
    if (e.code === 'KeyT') turn()
    if (e.code === 'KeyR') reset()
    if (e.code === 'KeyF') toggleScreen()
  },
  true,
)
window.addEventListener('keyup', (e) => keys.delete(e.code), true)
window.addEventListener('blur', () => {
  keys.clear()
  drag = null
  releaseStick()
})
const view = $('view')
view.onpointerdown = (e) => {
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
  view.setPointerCapture(e.pointerId)
}
view.onlostpointercapture = () => (drag = null)
view.onpointermove = (e) => {
  if (!drag || e.pointerId !== drag.id) return
  const k = 3.15 / Math.max(480, innerWidth)
  frame.yaw -= (e.clientX - drag.x) * k
  frame.pitch = Math.min(1.36, Math.max(-1.36, frame.pitch - (e.clientY - drag.y) * k))
  drag.x = e.clientX
  drag.y = e.clientY
}
const stick = $('stick')
function moveStick(e) {
  if (!stick.hasPointerCapture(e.pointerId)) return
  const rect = stick.getBoundingClientRect(),
    r = rect.width * 0.32
  const x = e.clientX - rect.left - rect.width / 2,
    y = e.clientY - rect.top - rect.height / 2
  const d = Math.max(r, Math.hypot(x, y))
  joyX = x / d
  joyY = y / d
  stick.firstElementChild.style.transform = 'translate(' + joyX * r + 'px,' + joyY * r + 'px)'
}
function releaseStick() {
  joyX = joyY = 0
  stick.firstElementChild.style.transform = ''
}
stick.onpointerdown = (e) => {
  stick.setPointerCapture(e.pointerId)
  moveStick(e)
}
stick.onpointermove = moveStick
stick.onlostpointercapture = releaseStick
for (const [button, key] of [
  ['up', 'Space'],
  ['down', 'ShiftLeft'],
]) {
  $(button).onpointerdown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    keys.add(key)
  }
  $(button).onlostpointercapture = () => keys.delete(key)
}
$('action').onclick = $('touchAction').onclick = action
$('inspect').onclick = inspect
document.addEventListener('focusin', (e) => {
  if (e.target.tagName === 'INPUT') keys.clear()
})
start()
