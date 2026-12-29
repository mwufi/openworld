import { createDoor } from '../../../sdk/door.js'
import { clamp } from '../../../sdk/geometry.js'
import { coast } from '../src/coast.js'
import { voyage } from './voyage.js'
import { previewNear } from '../src/visibility.js'
import { createExhibit } from '../src/css-exhibit.js'
import '../../../sdk/fonts.css'

const door = createDoor()
const canvas = document.querySelector('canvas')
const scene = coast(canvas, true)
const pass = createExhibit(true)
const journey = voyage(door, scene)
let dusk = 0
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
function render(now) {
  requestAnimationFrame(render)
  const dt = clamp((now - last) / 1000, 0, 0.1)
  last = now
  if (!door.visible) return
  const pose = door.active && !door.paused ? journey.move(door.pose, dt) : door.pose
  const { x, y, z, yaw, pitch, fov } = pose
  journey.display(pose, now)
  if (!journey.lit) dusk = 0
  else if (!door.paused) dusk = journey.reducedMotion ? 1 : Math.min(1, dusk + dt / 2.5)
  const camera = scene.camera
  camera.position.set(x, y, z)
  camera.rotation.set(pitch, yaw, 0, 'YXZ')
  camera.fov = fov
  camera.near = door.active ? 0.015 : previewNear(z, fov, camera.aspect)
  camera.updateProjectionMatrix()
  const garden = door.hasView('garden'),
    sunset = door.hasView('sunset')
  const key = [
    x,
    y,
    z,
    yaw,
    pitch,
    fov,
    camera.aspect,
    scene.blueprint,
    garden,
    sunset,
    door.active,
    journey.found,
    journey.height,
    dusk,
  ].join()
  // When the opening fills the screen, keep the CSS3D pass in front.
  // Only the village canvas can be skipped.
  const covered = door.occluded && (garden || sunset)
  if (canvas.hidden !== covered) canvas.hidden = covered
  // Birds and drifting specks live at the garden end. The sunset end
  // and the blueprint are static when the player isn't moving.
  const harbor = door.active && (x > 5 || z > 16)
  const animated =
    !scene.blueprint &&
    !journey.reducedMotion &&
    !door.paused &&
    (Math.cos(yaw) > -0.4 || (harbor && (journey.found !== 3 || journey.lit)))
  const redraw = !covered && budget(previous !== key, now, dt)
  if (
    !covered &&
    (redraw || previous !== key || (animated && now - lastPreview > (door.active ? 60 : 220)))
  ) {
    scene.render(journey.reducedMotion ? 2 : now / 1000, {
      bounds: door.bounds,
      preview: !door.active,
      garden,
      sunset,
      found: journey.found,
      liftY: journey.height,
      dusk,
    })
    previous = key
    lastPreview = now
  }
  pass.draw(camera, door.active && door.inspect)
  door.present(
    pose,
    scene.blueprint ? scene.stats.lines.toLocaleString('en-US') + ' ink lines' : '',
    journey.action(pose),
  )
}
let lastPreview = 0
door.ready({
  engine: 'Three.js r' + scene.stats.version,
  composite: 'cutout',
  action: 'Blueprint',
  inspect: 'Travel pass',
  hint: 'Follow the blue tiles and find two prisms to light the lighthouse.',
})
requestAnimationFrame(render)
