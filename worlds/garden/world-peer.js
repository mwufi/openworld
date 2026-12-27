// This adapter only translates between Godot's JavaScriptBridge and Door.
// Movement, flight, collectibles and both physics simulations stay in Godot.
import { createDoor } from '../sdk/door.js'

const door = createDoor()
const canvas = document.querySelector('canvas')
let last = performance.now(),
  loading = true,
  collected = false,
  reset = false
function resize() {
  const ratio = Math.min(devicePixelRatio, 1.55, Math.sqrt(2073600 / (innerWidth * innerHeight)))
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
    const frame = {
      ...door.pose,
      ...door.axes,
      dt,
      inside: door.active,
      embedded: door.open('harbor'),
      hasStar: collected,
      reset,
      action: door.action,
      inspect: door.active && door.inspect,
      gardenStart: true,
      drawMode: loading ? 2 : door.active ? 2 : door.visible ? 1 : 0,
    }
    reset = door.action = false
    return frame
  },
  present(x, y, z, star, version, bodies, contacts, marbles) {
    if (loading) {
      loading = false
      door.ready({
        engine: 'Godot ' + version,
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
