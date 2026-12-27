import { createDoor } from '../../sdk/door.js'
import { clamp } from '../../sdk/geometry.js'
import { coast } from '../../src/coast.js'
import { createExhibit } from '../../src/css-exhibit.js'
import '../../sdk/fonts.css'

const door = createDoor()
const scene = coast(document.querySelector('canvas'), true)
const pass = createExhibit(true)
function resize() {
  const ratio = Math.min(devicePixelRatio, 1.55, Math.sqrt(2073600 / (innerWidth * innerHeight)))
  scene.resize(Math.round(innerWidth * ratio), Math.round(innerHeight * ratio))
  scene.camera.aspect = innerWidth / innerHeight
}
resize()
addEventListener('resize', resize)
door.on('enter', () => {
  previous = ''
  pass.personalize(door.player)
})
door.on('player', () => pass.personalize(door.player))
door.on('reset', () => {
  if (scene.blueprint) scene.toggleBlueprint()
})
let last = performance.now()
function move(p, dt) {
  const { forward, side } = door.axes
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw)
  let x = clamp(p.x + (side * c - forward * s) * dt * 3.8, -4.54, 7.55)
  let z = p.z + (-forward * c - side * s) * dt * 3.8
  const north = z < 6
  const id = north ? 'garden' : 'sunset'
  if (Math.min(z, 12 - z) < 0.94) {
    if (Math.min(p.z, 12 - p.z) < 0.94 && door.open(id)) x = clamp(x, -1.57, 1.57)
    else if (Math.abs(x) > 1.57 || !door.open(id)) z = north ? 0.94 : 11.06
  }
  if (door.action) {
    door.action = false
    if (scene.toggleBlueprint())
      door.collect({ id: 'blueprint', icon: 'wave', name: 'Coastal blueprint' }).catch(() => {})
  }
  return { ...p, x, y: 1.6, z }
}
let previous = ''
function render(now) {
  requestAnimationFrame(render)
  const dt = clamp((now - last) / 1000, 0, 0.1)
  last = now
  if (!door.visible) return
  const pose = door.active ? move(door.pose, dt) : door.pose
  const { x, y, z, yaw, pitch, fov } = pose
  const camera = scene.camera
  camera.position.set(x, y, z)
  camera.rotation.set(pitch, yaw, 0, 'YXZ')
  camera.fov = fov
  camera.updateProjectionMatrix()
  const key = [x, y, z, yaw, pitch, fov, camera.aspect, scene.blueprint].join()
  // Birds and drifting specks live at the garden end. The sunset end
  // and the blueprint are static when the player isn't moving.
  const animated = !scene.blueprint && Math.cos(yaw) > -0.4 && !door.paused
  if (previous !== key || (animated && now - lastPreview > (door.active ? 60 : 220))) {
    scene.render(now / 1000)
    previous = key
    lastPreview = now
  }
  pass.draw(camera, door.active && door.inspect)
  door.present(pose, scene.blueprint ? scene.stats.lines.toLocaleString('en-US') + ' ink lines' : '')
}
let lastPreview = 0
door.ready({
  engine: 'Three.js r' + scene.stats.version,
  action: 'Blueprint',
  inspect: 'Travel pass',
  hint: 'Try blueprint mode or walk into the sunset.',
})
requestAnimationFrame(render)
