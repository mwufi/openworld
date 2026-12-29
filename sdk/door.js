// Doorway v2, dependency-free adapter. Call ready() after the first frame can
// be drawn. Send only your own simulation's camera through present().
import { fits, local, validPose, world } from './geometry.js'

const protocol = 'doorway/2'
const still = () => ({ forward: 0, side: 0, lift: 0 })
export function createDoor() {
  let port,
    startup,
    visit = 0,
    seq = 0,
    waiting = false,
    before = null,
    request = null
  let doors = [],
    open = new Set(),
    views = new Set()
  const pending = new Map(),
    listeners = new Map(),
    dynamic = new Map(),
    presses = new Set()
  let down = new Set(),
    counts = {}
  const door = {
    active: false,
    paused: false,
    occluded: false,
    bounds: null,
    visible: false,
    pose: { x: 0, y: 1.6, z: 0, yaw: 0, pitch: 0, fov: 62 },
    axes: still(),
    action: false,
    inspect: false,
    controls: null,
    pointer: null,
    player: null,
    bag: [],
    ready(info) {
      if (startup?.type === 'error') return
      startup = { engine: 'Web', ...info, type: 'ready', protocol }
      announce()
    },
    fail() {
      startup = { type: 'error' }
      announce()
    },
    open(id) {
      return open.has(id)
    },
    // A traversable link or a door behind you may have no visible view.
    // Only cut a transparent opening when the browser has one underneath.
    hasView(id) {
      return views.has(id)
    },
    // Named actions from ready({ controls }). An older viewer never sends any.
    held(id) {
      return down.has(id)
    },
    pressed(id) {
      return presses.delete(id)
    },
    // Lasts for this visit. The next one starts from ready() again.
    setControls(controls) {
      if (door.active) request = controls
    },
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event).add(fn)
      return () => listeners.get(event).delete(fn)
    },
    // Optional services. With no account, saves and souvenirs stay local.
    connect: () => call('connect'),
    ticket: () => call('ticket'),
    load: (slot = 'main') => call('load', { slot }),
    save: (data, slot = 'main', version) => call('save', { slot, data, version }),
    collect: (item) => call('collect', item),
    inventory: () => call('inventory'),
    scores: (board = 'main') => call('scores', { board }),
    submit: (score, board = 'main') => call('submit', { board, score }),
    addDoor(spec) {
      dynamic.set(spec.id, spec)
      if (startup?.type === 'ready') send({ type: 'register', door: spec })
    },
    removeDoor(id) {
      dynamic.delete(id)
      if (startup?.type === 'ready') send({ type: 'remove', id })
    },
    // Useful with existing game triggers and simple link-only integrations.
    cross(id) {
      if (!door.active || waiting || !open.has(id)) return false
      send({ type: 'cross', door: id, visit, pose: door.pose })
      waiting = true
      return true
    },
    present(pose, stats = '', action) {
      if (!door.visible || waiting || !validPose(pose)) return
      door.pose = pose
      if (door.active) {
        for (const d of doors) {
          const p = local(pose, d)
          // Someone already behind the arch is walking around it, not through.
          if (p.z > 0 || p.z < -0.65 || !fits(p) || (before && local(before, d).z <= 0)) continue
          if (door.cross(d.id)) return
          // Never let a player walk out into a missing or loading world.
          Object.assign(pose, world({ ...p, z: 0.04 }, d))
        }
      }
      before = { x: pose.x, y: pose.y, z: pose.z }
      const frame = { type: 'frame', visit, pose, stats: String(stats).slice(0, 96), active: door.active }
      if (door.active && typeof action === 'string') frame.action = action
      if (door.active && request) {
        frame.controls = request
        request = null
      }
      send(frame)
    },
  }
  function clear() {
    request = door.controls = door.pointer = null
    down = new Set()
    counts = {}
    presses.clear()
  }
  function emit(event, value) {
    for (const fn of listeners.get(event) || []) fn(value)
  }
  function send(payload) {
    port?.postMessage(payload)
  }
  function announce() {
    // The engine can finish loading or fail before the viewer connects.
    if (!port || !startup) return
    send(startup)
    if (startup.type === 'error') return
    for (const spec of dynamic.values()) send({ type: 'register', door: spec })
  }
  function call(method, args = {}) {
    if (!door.active) return Promise.reject(new Error('Enter the game first.'))
    const id = ++seq
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending.delete(id)
        reject(new Error('Door request timed out.'))
      }, 30000)
      pending.set(id, { resolve, reject, timeout })
      send({ type: 'request', visit, method, id, args })
    })
  }
  function receive({ data: m }) {
    if (!m || !Number.isSafeInteger(m.visit) || m.visit < visit) return
    if (m.visit > visit) {
      const wasActive = door.active
      if (!['activate', 'preview', 'suspend'].includes(m.type)) return
      visit = m.visit
      waiting = false
      before = null
      clear()
      open.clear()
      views.clear()
      door.axes = still()
      door.active = door.visible = door.inspect = door.action = door.paused = door.occluded = false
      door.bag = []
      door.bounds = null
      door.player = null
      for (const { reject, timeout } of pending.values()) {
        clearTimeout(timeout)
        reject(new Error('Visit ended.'))
      }
      pending.clear()
      if (wasActive) emit('leave')
    }
    if (m.type === 'suspend') {
      door.visible = door.active = false
      emit('suspend')
      return
    }
    if (m.type === 'preview' && validPose(m.pose) && !door.active) {
      door.visible = true
      door.paused = m.paused === true
      const box = m.bounds
      door.bounds =
        Array.isArray(box) &&
        box.length === 4 &&
        box.every((n) => Number.isFinite(n) && n >= 0 && n <= 1) &&
        box[0] < box[2] &&
        box[1] < box[3]
          ? box
          : null
      door.pose = m.pose
      return
    }
    if (m.type === 'activate' && validPose(m.pose)) {
      waiting = false
      door.active = door.visible = true
      door.pose = m.pose
      doors = m.doors || []
      open = new Set(m.open || [])
      door.player = m.player ?? null
      door.bag = m.bag || []
      if (m.reset) emit('reset')
      emit('enter', m)
      return
    }
    if (!door.active) return
    if (m.type === 'stay' && waiting && validPose(m.pose)) {
      door.pose = m.pose
      door.axes = still()
      waiting = false
      before = null
      emit('stay', m.pose)
    } else if (m.type === 'doors') {
      doors = m.doors
      open = new Set(m.open)
      views = new Set(m.views)
    } else if (m.type === 'player') {
      door.player = m.player
      door.bag = m.bag
      emit('player', door.player)
    } else if (m.type === 'response') {
      const task = pending.get(m.id)
      if (!task) return
      pending.delete(m.id)
      clearTimeout(task.timeout)
      if (m.error) task.reject(Object.assign(new Error(m.error), m.code && { code: m.code }))
      else task.resolve(m.value)
    } else if (m.type === 'input' && !waiting) {
      const { forward, side, lift, yaw, pitch, fov } = m
      if (
        ![forward, side, lift, yaw, pitch, fov].every(Number.isFinite) ||
        Math.max(Math.abs(forward), Math.abs(side), Math.abs(lift)) > 1
      )
        return
      Object.assign(door.pose, { yaw, pitch, fov })
      door.axes = { forward, side, lift }
      door.inspect = m.inspect === true
      door.paused = m.paused === true
      door.occluded = m.occluded === true
      if (m.action) door.action = true
      door.controls = m.controls ?? null
      door.pointer = m.pointer ?? null
      down = new Set(m.held)
      for (const id in m.presses) if (m.presses[id] > (counts[id] || 0)) presses.add(id)
      Object.assign(counts, m.presses)
      // Don't fire an action the game has just put away.
      for (const id of presses) if (!m.controls?.actions.includes(id)) presses.delete(id)
    }
  }
  function handshake(e) {
    if (
      port ||
      window.parent === window ||
      e.source !== window.parent ||
      e.data?.protocol !== protocol ||
      e.data?.type !== 'connect' ||
      !e.ports[0]
    )
      return
    if (!document.referrer || new URL(document.referrer).origin !== e.origin) return
    port = e.ports[0]
    port.onmessage = receive
    window.removeEventListener('message', handshake)
    announce()
  }
  window.addEventListener('message', handshake)
  return door
}
