// A small game with stats. E collects a coin. V signs in. The viewer
// owns the pointer and keyboard, so the game reads its actions from Door.
import { createDoor } from '../sdk/door.js'
import { draw } from './draw.js'
import { doorPlayer } from './player.js'

const door = createDoor()
const hud = document.querySelector('#hud')
let player = null
let busy = false
let held = false

const accounts = doorPlayer(door, (state) => {
  player = state
  show()
})
function show(note) {
  hud.hidden = !door.active
  hud.textContent =
    note ??
    (!player
      ? 'Can’t load your stats'
      : player.player.coins + ' coins · ' + (player.guest ? 'Guest (V to sign in)' : 'Signed in'))
}
async function once(task) {
  if (busy) return
  busy = true
  try {
    await task()
  } catch (error) {
    show(error.message)
  } finally {
    busy = false
  }
}

door.on('leave', () => (hud.hidden = true))
door.ready({ engine: 'Canvas 2D', action: 'Collect a coin', inspect: 'Sign in' })
let last = performance.now()
function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (!door.visible) return
  const pose = { ...door.pose }
  if (door.active && !door.paused) {
    pose.z -= 4 * Math.cos(pose.yaw) * door.axes.forward * dt
    if (!door.open('pier')) pose.z = Math.max(0.15, pose.z)
    if (!door.open('exit')) pose.z = Math.min(7.85, pose.z)
    if (door.action && player)
      once(async () => {
        // Read the result first. A renewed session replaces the player object.
        const updated = await accounts.request('/coins')
        if (player) player.player = updated
        show()
      })
    // V stays on until pressed again, so only react when it changes.
    if (door.inspect !== held) {
      held = door.inspect
      if (player?.guest) once(accounts.signIn)
    }
    door.action = false
  }
  draw(pose, false)
  door.present(pose)
}
requestAnimationFrame(frame)
