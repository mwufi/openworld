import { createDoor } from '../sdk/door.js'
import { race, distance, move } from './track.js'
import { road } from './road.js'

const door = createDoor()
const canvas = document.querySelector('canvas')
const draw = road(canvas)
const $ = (id) => document.getElementById(id)
let game = race(),
  last = 0,
  best = 0,
  table = [],
  playerVisit = 0,
  standings = false
// A souvenir is cosmetic. It can never change race speed or score.
let starIssuer,
  starTrim = false
function rewards() {
  starTrim = !!starIssuer && door.bag.some((i) => i.world === starIssuer && i.id === 'sun-star')
  $('livery').hidden = !starTrim
}
fetch('./rewards.json', { credentials: 'omit' })
  .then((r) => r.json())
  .then((config) => {
    starIssuer = config.starIssuer
    rewards()
  })
  .catch(() => {})
door.on('enter', rewards)
door.on('player', rewards)
function restart() {
  game = race()
  best = 0
  table = []
  standings = false
  const visit = ++playerVisit
  door
    .load('race')
    .then((save) => {
      if (visit !== playerVisit) return
      best = Math.max(best, Number(save.data?.best) || 0)
    })
    .catch(() => {})
}
door.on('enter', restart)
door.on('player', () => {
  if (!game.elapsed) restart()
})
door.on('leave', () => {
  $('hud').hidden = true
  playerVisit++
})
function result(rows) {
  return rows
    .slice(0, 5)
    .map((r, i) => i + 1 + '  ' + r.name.slice(0, 12) + '    ' + r.score)
    .join('\n')
}
function finish() {
  best = Math.max(game.score, best)
  const visit = playerVisit
  door.save({ best }, 'race').catch(() => {})
  door
    .submit(game.score, 'sprint')
    .then((rows) => {
      if (visit === playerVisit) table = rows
    })
    .catch(() => {})
  door.collect({ id: 'sunset-cup', name: 'Sunset cup', icon: 'flag' }).catch(() => {})
}
function label(node, value) {
  if (node.textContent !== String(value)) node.textContent = value
}
function hud() {
  if ($('hud').hidden) $('hud').hidden = false
  label($('points'), '◆ ' + game.score)
  label($('speed'), Math.round(Math.abs(game.speed) * 3.6))
  $('meter').style.width = Math.round(Math.min(100, (-door.pose.z / distance) * 100)) + '%'
  const back = Math.cos(door.pose.yaw) < 0
  label(
    $('hint'),
    back
      ? 'RETURN TO COAST'
      : game.turbo
        ? 'BOOST!'
        : game.crash
          ? 'BARRIER  −50'
          : 'BOOST  ' + ('▰'.repeat(game.boosts) || 'EMPTY'),
  )
  if (door.inspect && !standings) {
    const visit = playerVisit
    door
      .scores('sprint')
      .then((rows) => {
        if (visit === playerVisit) table = rows
      })
      .catch(() => {})
  }
  standings = door.inspect
  const finished = game.done && !back && door.pose.z < -distance + 2
  const hidden = !finished && !standings
  if ($('board').hidden !== hidden) $('board').hidden = hidden
  if (!$('board').hidden) {
    $('board').querySelector('h1').textContent = standings ? 'TOP RUNS' : 'FINISH   ' + game.score
    $('times').textContent = standings
      ? result(table) || 'Finish a run to post a score.'
      : game.elapsed.toFixed(2) + ' S    ' + game.gems + '/15 GEMS\nBEST   ' + best
    $('board').querySelector('small').textContent = standings
      ? 'V  CLOSE'
      : 'E  RACE AGAIN   ·   T  TURN BACK'
  }
}
let pausedView
addEventListener('resize', () => {
  pausedView = null
})
door.on('suspend', () => {
  pausedView = null
})
function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.09, (now - last) / 1000)
  if (!door.visible) return
  last = now
  if (door.active && !door.paused) {
    if (door.action && game.done) {
      game = race()
      door.pose.z = -2
      door.pose.x = 0
      door.action = false
    }
    const done = game.done
    door.pose = move(game, door.pose, door.axes, door.action, dt, door.open('start'))
    door.action = false
    if (!done && game.done) finish()
    hud()
  }
  const covered = door.occluded && door.hasView('start')
  if (canvas.hidden !== covered) canvas.hidden = covered
  // Still send heartbeats when a menu covers the game or its preview.
  const { x, y, z, pitch, yaw, fov } = door.pose
  const key =
    door.paused && !covered
      ? [
          x,
          y,
          z,
          pitch,
          yaw,
          fov,
          door.active,
          door.hasView('start'),
          door.player?.color,
          starTrim,
          door.bounds,
        ].join()
      : null
  if (!covered && (key === null || key !== pausedView)) draw(door.pose, game, door, now / 1000, starTrim)
  pausedView = key
  door.present(door.pose, game.elapsed > 0 ? game.elapsed.toFixed(1) + ' s · ' + game.gems + '/15 gems' : '')
}
door.ready({
  engine: 'Canvas 2D',
  composite: 'cutout',
  movement: 'Drive',
  action: 'Boost',
  inspect: 'Top runs',
  hint: 'Steer through the gold gems. Boost through barriers.',
})
requestAnimationFrame(frame)
