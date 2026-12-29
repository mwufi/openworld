import { createDoor } from '../sdk/door.js'
import { entrance, wrap } from '../sdk/geometry.js'
import { draw } from './draw.js'

// Replace movePlayer and draw with your own controls and renderer. The room
// runs from z=0 to z=8. Both arches are centered on x=0.
function movePlayer(p, axes, dt, open) {
  p.z -= 4 * Math.cos(p.yaw) * axes.forward * dt
  if (!open('pier')) p.z = Math.max(0.15, p.z)
  if (!open('exit')) p.z = Math.min(7.85, p.z)
}

const game = new URL('../', import.meta.url)
// Use a viewer on this computer while developing and the public one once published.
const viewer = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  ? 'http://localhost:8080/'
  : 'https://door-viewer.go-tools.workers.dev/'
const door = window === window.parent ? standalone() : createDoor()
door.ready({ engine: 'Canvas 2D', hint: 'Walk through the pink arch. Press T and walk back to return.' })
let last = performance.now()
function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (!door.visible) return
  const pose = { ...door.pose }
  if (door.active && !door.paused) movePlayer(pose, door.axes, dt, door.open)
  draw(pose, false)
  door.present(pose)
}
requestAnimationFrame(frame)

// The same game loads directly on its own site. In that mode the exits
// stay closed until the player chooses a browser that can connect them.
function standalone() {
  const start = { x: 0, y: 1.6, z: 4, yaw: Math.PI, pitch: 0, fov: 62 }
  const state = {
    active: true,
    visible: true,
    axes: { forward: 0 },
    pose: { ...start },
    ready() {},
    present(pose) {
      state.pose = pose
    },
    open() {
      return false
    },
  }
  const turn = () => (state.pose.yaw = wrap(state.pose.yaw + Math.PI))
  const stop = () => (state.axes.forward = 0)
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyW') state.axes.forward = 1
    if (e.code === 'KeyS') state.axes.forward = -1
    if (e.code === 'KeyT' && !e.repeat) turn()
  })
  window.addEventListener('keyup', (e) => {
    if (['KeyW', 'KeyS'].includes(e.code)) stop()
  })
  window.addEventListener('blur', stop)
  document.querySelector('#turn')?.addEventListener('click', turn)
  const walk = document.querySelector('#forward')
  walk?.addEventListener('pointerdown', (event) => {
    walk.setPointerCapture(event.pointerId)
    state.axes.forward = 1
  })
  walk?.addEventListener('lostpointercapture', stop)
  const link = document.querySelector('#visit')
  if (link) {
    // Only share an entrance from our manifest. The page URL may include a private launch token.
    function selectEntrance(doors, reset = false) {
      const gate = doors.find(({ id }) => id === location.hash.slice(1))
      const target = new URL(game)
      if (gate) {
        target.hash = gate.id
        state.pose = entrance({ x: 0, y: 0, z: 0, yaw: 0, ...gate }, start.fov)
      } else if (reset) {
        state.pose = { ...start }
      }
      link.href = viewer + '#visit=' + encodeURIComponent(target.href)
    }
    fetch(new URL('.well-known/door.json', game))
      .then((response) => response.json())
      .then(({ name, doors = [] }) => {
        document.title = name
        document.querySelector('h1').textContent = name
        selectEntrance(doors)
        window.addEventListener('hashchange', () => selectEntrance(doors, true))
      })
      .catch(() => selectEntrance([]))
  }
  return state
}
