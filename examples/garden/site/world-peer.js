// This adapter only translates between Godot's JavaScriptBridge and Door.
// Movement, flight, collectibles and both physics simulations stay in Godot.
import { createDoor } from '../sdk/door.js'

const door = createDoor()
const canvas = document.querySelector('canvas')
let last = performance.now(),
  loading = true,
  collected = false,
  reset = false,
  crystals = 0
// Matches Draw in examples/garden/godot/main.gd. When a portal fills the whole screen,
// keep simulating movement so the player can still cross.
const idle = 0,
  preview = 1,
  active = 2,
  occluded = 3
let scale = 1,
  slow = 0,
  movingAt = -Infinity,
  lastYaw,
  lastPitch,
  pausedView
function resize() {
  pausedView = null
  const ratio = Math.min(devicePixelRatio, 1.4, Math.sqrt(1440000 / (innerWidth * innerHeight))) * scale
  canvas.width = Math.round(innerWidth * ratio)
  canvas.height = Math.round(innerHeight * ratio)
}
resize()
addEventListener('resize', resize)
function sync() {
  collected = door.bag.some((item) => item.world === location.origin && item.id === 'sun-star')
}
door.on('enter', sync)
door.on('player', sync)
door.on('reset', () => {
  reset = true
})
window.doorway = {
  sample() {
    const now = performance.now()
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    if (door.visible) {
      if (
        door.axes.forward ||
        door.axes.side ||
        door.axes.lift ||
        !door.active ||
        door.pose.yaw !== lastYaw ||
        door.pose.pitch !== lastPitch
      )
        movingAt = now
      lastYaw = door.pose.yaw
      lastPitch = door.pose.pitch
      if (dt > 0.038) slow++
      else slow = 0
      const moving = now - movingAt < 290
      const next = !moving ? 1 : slow >= 3 ? 0.6 : scale
      if (next !== scale) {
        scale = next
        resize()
      }
    } else slow = 0
    // Only skip the garden when there's nothing in front of the view.
    const skip = door.occluded && door.hasView('harbor') && !door.inspect && !crystals
    if (canvas.hidden !== skip) canvas.hidden = skip
    // Hold the last painted view behind menus. The bridge keeps polling so
    // a new doorway, a resize or closing the menu can wake the renderer.
    const { x, y, z, yaw, pitch, fov } = door.pose
    const key =
      door.visible && door.paused && !skip
        ? [x, y, z, yaw, pitch, fov, door.active, door.inspect, door.hasView('harbor'), collected].join()
        : null
    const held = key !== null && key === pausedView
    pausedView = key
    let drawMode = active
    if (!loading) {
      if (!door.visible) drawMode = idle
      else if (skip || held) drawMode = occluded
      else if (!door.active) drawMode = preview
    }
    const frame = {
      ...door.pose,
      ...door.axes,
      dt,
      inside: door.active,
      embedded: door.open('harbor'),
      view: door.hasView('harbor'),
      hasStar: collected,
      reset,
      action: door.action,
      inspect: door.active && door.inspect,
      gardenStart: true,
      drawMode,
    }
    reset = door.action = false
    return frame
  },
  present(x, y, z, star, version, bodies, contacts, marbles) {
    crystals = bodies
    if (loading) {
      loading = false
      door.ready({
        engine: 'Godot ' + version,
        composite: 'cutout',
        action: 'Crystal rain',
        flight: true,
        inspect: 'Pinball',
        hint: 'Walk toward the arch to pick up the star.',
      })
    }
    if (door.active && star && !collected) {
      collected = true
      door.collect({ id: 'sun-star', name: 'Sun star', icon: 'star' }).catch(() => {})
    }
    const stats = marbles
      ? marbles + ' pinballs · ' + bodies + ' crystals'
      : bodies
        ? bodies + ' crystals · ' + contacts + ' contacts'
        : ''
    door.present({ ...door.pose, x, y, z }, stats)
  },
}
new window.Engine({
  canvas,
  executable: 'world',
  canvasResizePolicy: 0,
  focusCanvas: false,
  persistentPaths: [],
  onExit: () => door.fail(),
})
  .startGame()
  .catch((error) => {
    console.error(error)
    door.fail()
  })
