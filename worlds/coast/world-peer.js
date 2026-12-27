import { createDoor } from '../../sdk/door.js'
import { clamp } from '../../sdk/geometry.js'
import { coast } from '../../src/coast.js'
import { previewNear } from '../../src/visibility.js'
import { createExhibit } from '../../src/css-exhibit.js'
import '../../sdk/fonts.css'

const door = createDoor()
const canvas = document.querySelector('canvas')
const scene = coast(canvas, true)
const pass = createExhibit(true)
let previous = '',
  scale = 1,
  motionScale = 1,
  lastMove = -Infinity,
  slow = 0,
  fast = 0
function resize() {
  previous = ''
  const ratio = Math.min(devicePixelRatio, 1.4, Math.sqrt(1440000 / (innerWidth * innerHeight)))
  scene.resize(Math.round(innerWidth * ratio * scale), Math.round(innerHeight * ratio * scale))
  scene.camera.aspect = innerWidth / innerHeight
}
resize()
addEventListener('resize', resize)
function budget(changed, now, dt) {
  // Reduce resolution after a stall or a series of missed frames.
  // Restore full detail when the camera stops moving.
  if (changed) {
    if (now - lastMove < 240) {
      if (dt > 0.06) motionScale = 0.5
      slow = dt > 0.032 ? slow + 1 : 0
      fast = dt < 0.021 ? fast + 1 : 0
      if (slow >= 3) {
        motionScale = Math.max(0.5, motionScale - (dt > 0.051 ? 0.5 : 0.25))
        slow = fast = 0
      } else if (fast >= 75) {
        motionScale = Math.min(1, motionScale + 0.25)
        fast = slow = 0
      }
    }
    lastMove = now
  }
  const target = now - lastMove < 200 ? motionScale : 1
  if (target !== scale) {
    scale = target
    resize()
    return true
  }
  return false
}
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
  camera.near = door.active ? 0.015 : previewNear(z, fov, camera.aspect)
  camera.updateProjectionMatrix()
  const garden = door.hasView('garden'),
    sunset = door.hasView('sunset')
  const key = [x, y, z, yaw, pitch, fov, camera.aspect, scene.blueprint, garden, sunset, door.active].join()
  // When the opening fills the screen, keep the CSS3D pass in front.
  // Only the village canvas can be skipped.
  const covered = door.occluded && (garden || sunset)
  if (canvas.hidden !== covered) canvas.hidden = covered
  // Birds and drifting specks live at the garden end. The sunset end
  // and the blueprint are static when the player isn't moving.
  const animated = !scene.blueprint && Math.cos(yaw) > -0.4 && !door.paused
  const redraw = !covered && budget(previous !== key, now, dt)
  if (
    !covered &&
    (redraw || previous !== key || (animated && now - lastPreview > (door.active ? 60 : 220)))
  ) {
    scene.render(now / 1000, { bounds: door.bounds, preview: !door.active, garden, sunset })
    previous = key
    lastPreview = now
  }
  pass.draw(camera, door.active && door.inspect)
  door.present(pose, scene.blueprint ? scene.stats.lines.toLocaleString('en-US') + ' ink lines' : '')
}
let lastPreview = 0
door.ready({
  engine: 'Three.js r' + scene.stats.version,
  composite: 'cutout',
  action: 'Blueprint',
  inspect: 'Travel pass',
  hint: 'Try blueprint mode or walk into the sunset.',
})
requestAnimationFrame(render)
