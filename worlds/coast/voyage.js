import { trip, stepTrip, liftAction, waypoint, restore } from '../../src/beacon-trip.js'
import { gallery, landing } from '../../src/lighthouse-route.js'
import './voyage.css'

export function voyage(door, scene) {
  const compass = document.querySelector('#voyage')
  const label = document.querySelector('#progress')
  const name = document.querySelector('#waypoint')
  const needle = document.querySelector('#needle')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  let state,
    notice,
    until = 0,
    revision = 0
  const announce = (text) => {
    notice = text
    until = performance.now() + 2300
  }

  // Saves are origin-scoped by Door. Ignore late reads from an earlier visit
  // or a previous profile. The player can finish even with storage disabled.
  async function load() {
    const request = ++revision
    try {
      const result = await door.load('lighthouse')
      if (request !== revision) return
      state.found = 0
      state.lit = false
      restore(state, result.data)
    } catch {
      if (request === revision) announce('Save unavailable')
    }
  }
  door.on('enter', () => {
    state = trip(door.pose)
    until = 0
    load()
  })
  door.on('leave', () => {
    revision++
    state = null
    compass.hidden = true
  })
  door.on('player', load)

  function move(p, dt) {
    const useLift = door.action && !!liftAction(state, p)
    if (door.action) {
      door.action = false
      if (useLift) {
        if (scene.blueprint) scene.toggleBlueprint()
      } else if (scene.toggleBlueprint()) {
        door.collect({ id: 'blueprint', icon: 'wave', name: 'Coastal blueprint' }).catch(() => {})
      }
    }
    const { found, lit } = state
    const pose = stepTrip(state, p, door.axes, dt, door.open, useLift, reduce.matches)
    if (state.found !== found || state.lit !== lit) {
      const request = ++revision
      if (state.found !== found) announce(state.found === 3 ? 'Both prisms found' : 'One prism found')
      door.save({ found: state.found, lit: state.lit }, 'lighthouse').catch(() => {
        if (request === revision) announce('Progress not saved')
      })
      if (state.lit && !lit) {
        door.collect({ id: 'lighthouse', icon: 'gem', name: 'Lighthouse prism' }).catch(() => {})
      }
    }
    return pose
  }

  function display(p, now) {
    const shown = door.active && !door.inspect && (p.x > 3.8 || p.z > 16)
    if (shown === compass.hidden) compass.hidden = !shown
    if (!shown) return
    const way = waypoint(state, p)
    const heading = now < until ? notice : innerWidth > 640 ? way.label : way.label.replace(' · E', '')
    const ready = liftAction(state, p)
    const target = way.name + (ready ? '' : ' · ' + way.meters + ' m')
    if (label.textContent !== heading) label.textContent = heading
    if (name.textContent !== target) name.textContent = target
    const rotation =
      'rotate(' + (ready ? (state.height === gallery ? Math.PI : 0) : way.angle).toFixed(3) + 'rad)'
    if (needle.style.transform !== rotation) needle.style.transform = rotation
  }
  return {
    move,
    display,
    action: (p) => state && liftAction(state, p),
    get found() {
      return state?.found ?? 0
    },
    get lit() {
      return !!state?.lit
    },
    get height() {
      return state?.height ?? landing
    },
    get reducedMotion() {
      return reduce.matches
    },
  }
}
