import { createDoor } from '/sdk/door.js'
import { aim } from '/sdk/geometry.js'
import { draw, hud } from './draw.js'
import { lineup, load, scatter, step, trace } from './rules.js'

const map = { id: 'map', label: 'Point', bind: 'KeyQ' }
const fire = { id: 'fire', label: 'Fire', bind: 'primary' }
const lock = {
  pointer: 'lock',
  actions: [
    fire,
    { id: 'aim', label: 'Aim', bind: 'secondary' },
    { id: 'reload', label: 'Reload', bind: 'KeyR' },
    map,
  ],
}
const cursor = { pointer: 'cursor', actions: [fire, map] }

const door = createDoor()
door.ready({
  engine: 'Canvas 2D',
  action: 'Fire',
  hint: 'Knock down the targets. The gate behind you leads to Rally.',
  controls: lock,
})

let time = 0,
  last = 0,
  score = 0,
  shots = 0,
  steady = 0,
  kick = 0,
  gun = load(),
  targets = lineup(),
  marks = []
door.on('reset', () => {
  score = shots = 0
  gun = load()
  targets = lineup()
  marks = []
})

function move(p, { forward, side }, dt) {
  const s = Math.sin(p.yaw),
    c = Math.cos(p.yaw)
  p.x += (c * side - s * forward) * 3.6 * dt
  p.z -= (s * side + c * forward) * 3.6 * dt
  // Only the gate leads past the back wall. present() handles the crossing.
  const gate = Math.abs(p.x) < 1.5
  p.x = Math.max(-6, Math.min(6, p.x))
  p.z = Math.max(gate ? -0.5 : 0.4, Math.min(8.2, p.z))
}

function shoot(p, at, spread) {
  const ray = scatter(aim(p, innerWidth / innerHeight, at.x, at.y), spread)
  const hit = trace(p, ray, targets, time)
  shots++
  kick = 1
  if (!hit) return
  if (hit.target) {
    hit.target.hit = time
    score += hit.points
  }
  marks.push({ point: hit.point, text: hit.target && '+' + hit.points, age: 0 })
}

function play(p, dt) {
  move(p, door.axes, dt)
  // An older viewer grants nothing. E still fires, and the gun loads itself.
  const granted = door.controls?.actions ?? []
  const pointing = door.controls?.pointer === 'cursor'
  if (door.pressed('map')) door.setControls(pointing ? lock : cursor)
  const auto = !granted.includes('reload')
  steady += ((door.held('aim') ? 1 : 0) - steady) * Math.min(1, dt * 14)
  kick = Math.max(0, kick - dt * 8)
  const spread = pointing ? 0 : 0.02 - 0.017 * steady
  const pressed = door.pressed('fire') || door.action
  const reload = door.pressed('reload')
  const at = (pointing && door.pointer) || { x: 0.5, y: 0.5 }
  if (step(gun, dt, { held: door.held('fire'), pressed, reload, auto })) shoot(p, at, spread)
  return { score, gun, spread, kick, steady, auto, cursor: pointing && at }
}

let panel
function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (!door.visible) return
  const p = { ...door.pose }
  if (!door.paused) {
    time += dt
    for (const mark of marks) mark.age += dt
    marks = marks.filter((mark) => mark.age < 0.8)
    if (door.active) panel = play(p, dt)
  }
  door.action = false
  draw(p, { targets, time, marks })
  if (door.active && panel) hud(panel)
  window.range = { score, shots, ammo: gun.ammo, mode: door.controls?.pointer ?? 'drag' }
  door.present(p)
}
requestAnimationFrame(frame)
