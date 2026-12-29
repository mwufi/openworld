import { address, discover, root } from './manifest.js'
import { arrive, atExit, clamp, entrance, local, spring, through, validPose, world, wrap } from '../sdk/geometry.js'
import { aperture, nearPlane, portalViews } from './projection.js'
import { Peer } from './peer.js'
import { deviceCheck, Unsupported } from './device.js'

const maxResidents = 4
export function verticalFov(aspect) {
  return clamp((360 / Math.PI) * Math.atan(0.46 / aspect), 62, 96)
}
export function resolvedDoors(doors, trail) {
  const back = trail.at(-1)
  return doors.map((d) =>
    back?.id === d.id ? { ...d, mode: 'live', href: back.href, returning: true } : { ...d },
  )
}
// Keep browser-owned destinations, history and frames out of game messages.
export function geometryOf(gates) {
  return gates.map(({ id, x, y, z, yaw }) => ({ id, x, y, z, yaw }))
}
export function onward(trail, gate, here, destination) {
  if (gate.returning) return trail.slice(0, -1)
  return [...trail, { id: destination.id, href: here + '#' + gate.id }].slice(-32)
}
// A game reports its pose after drawing. The browser forwards it on the
// next tick and the destination draws on its own tick. At racing speeds
// those two frames can leave the bottom of the opening looking under the
// far floor. Lead only the preview toward the threshold, never the player.
export function previewEye(pose, previous, gate, steps) {
  if (!previous || !steps) return pose
  const point = local(pose, gate)
  const step = local(previous, gate).z - point.z
  if (step <= 0 || step > 2.5 || point.z <= 0.04) return pose
  point.z = Math.max(0.04, point.z - steps * step)
  return { ...pose, ...world(point, gate) }
}

// A game only has to report where its player is. Find the door they walked
// through since the last frame, and where on the threshold they crossed it.
// A longer step is a teleport or a respawn, not a walk.
export function walkedThrough(gates, from, to) {
  if (Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) > 2.5) return
  for (const gate of gates) {
    const a = local(from, gate),
      b = local(to, gate)
    if (a.z <= 0 || b.z > 0) continue
    const t = a.z / (a.z - b.z)
    const x = a.x + (b.x - a.x) * t,
      y = a.y + (b.y - a.y) * t
    // The eye has to fit under the curve of the arch, 0.2 m inside its edge.
    if (Math.abs(x) > 1.6 || y < 0.3 || y > spring + Math.sqrt(1.6 * 1.6 - x * x)) continue
    return { gate, pose: { ...to, ...world({ x, y, z: Math.max(b.z, -0.65) }, gate) } }
  }
}

// A closed door should feel like a wall. Remove the part of the player's
// movement that pushes into it and let them slide along it or back away.
export function againstDoor(input, yaw, gate) {
  const angle = yaw - gate.yaw,
    c = Math.cos(angle),
    s = Math.sin(angle)
  const push = input.forward * c + input.side * s
  if (push <= 0) return input
  const forward = input.forward - push * c,
    side = input.side - push * s
  // Many games turn any input into full speed, so don't drift sideways when
  // the player is walking almost straight at the door.
  if (Math.hypot(forward, side) < 0.3) return { ...input, forward: 0, side: 0 }
  return { ...input, forward, side }
}

export class Navigation {
  constructor({ stage, settings, player, controls, ui }) {
    Object.assign(this, { stage, settings, player, controls, ui })
    this.views = portalViews()
    this.missing = deviceCheck()
    this.peers = new Map()
    this.loading = new Map()
    this.gates = []
    this.trail = []
    this.sequence = 0
    this.index = 0
    this.maxIndex = 0
    this.action = false
    this.inspect = false
    this.fov = verticalFov(innerWidth / innerHeight)
    addEventListener('resize', () => {
      this.fov = verticalFov(innerWidth / innerHeight)
    })
    addEventListener('popstate', (e) => {
      this.controls.release()
      this.go(this.fromHash(), { restore: e.state?.door, replace: true })
    })
    addEventListener('visibilitychange', () => {
      this.controls.release()
      if (!document.hidden) for (const p of this.peers.values()) p.lastSeen = performance.now()
    })
    addEventListener('pagehide', () => this.snapshot())
    this.last = performance.now()
  }
  // Reset every engine when changing users. A running game can retain
  // private state even after its SDK has cleared the previous visitor.
  disconnect() {
    this.snapshot()
    ++this.sequence
    this.current = null
    this.near = null
    this.gates = []
    this.controls.release()
    for (const peer of this.peers.values()) peer.close()
    this.peers.clear()
    this.loading = new Map()
  }
  start() {
    requestAnimationFrame((now) => this.tick(now))
    return this.go(this.fromHash(), { replace: true, restore: history.state?.door })
  }
  fromHash() {
    const hash = location.hash.slice(1)
    if (hash.startsWith('visit=')) {
      try {
        return decodeURIComponent(hash.slice(6))
      } catch {
        return this.settings.home
      }
    }
    return this.settings.home + (hash ? '#' + hash : '')
  }
  async load(href) {
    const key = root(href)
    const url = new URL(key)
    if (url.origin === location.origin && !(this.settings.site && key === this.settings.home))
      throw Error('Enter a game URL on a separate origin.')
    if (this.peers.has(key)) return this.peers.get(key).ready
    const loading = this.loading
    if (!loading.has(key)) {
      const promise = discover(key, AbortSignal.timeout(14000))
        .then(async (info) => {
          const missing = await this.missing(info.requires)
          if (loading !== this.loading) throw Error('Visit ended.')
          if (missing.length) throw new Unsupported(info, missing)
          const peer = new Peer(info, this)
          this.peers.set(key, peer)
          return peer.ready
        })
        .finally(() => loading.delete(key))
      this.loading.set(key, promise)
    }
    return this.loading.get(key)
  }
  async go(href, { restore, replace = false, reset = false } = {}) {
    const sequence = ++this.sequence
    this.busy = true
    this.ui.loading(href)
    try {
      const url = address(href)
      const peer = await this.load(url.href)
      if (sequence !== this.sequence) return
      const gate = url.hash && peer.doors.find((d) => d.id === url.hash.slice(1))
      if (url.hash && !gate) throw Error('This world has no entrance named ' + url.hash.slice(1) + '.')
      const pose = validPose(restore?.pose) ? restore.pose : gate ? entrance(gate, this.fov) : peer.start
      if (!replace) this.snapshot()
      if (restore) {
        this.index = restore.index
        this.maxIndex = Math.max(this.index, this.maxIndex)
      }
      this.activate(peer, pose, { href: url.href, trail: restore?.trail || [], replace, reset })
    } catch (error) {
      if (sequence === this.sequence) {
        this.busy = false
        if (error instanceof Unsupported) this.ui.unsupported(href, error)
        else this.ui.failure(href, error.message)
        if (this.current) this.snapshot()
      }
    }
  }
  snapshot() {
    if (!this.current) return
    const { href, pose, index, trail } = this
    this.savedAt = performance.now()
    history.replaceState({ door: { href, pose: { ...pose }, index, trail } }, '', this.hash())
  }
  hash() {
    if (this.href === this.settings.home) return location.pathname + location.search
    return '#visit=' + encodeURIComponent(this.href)
  }
  activate(peer, pose, { href, trail, replace = false, reset = false, walking = false }) {
    ++this.sequence
    this.busy = false
    this.inspect = false
    this.action = false
    for (const other of this.peers.values()) if (other !== peer) other.suspend()
    this.current = peer
    this.previous = null
    this.held = null
    this.advancing = false
    this.pose = { ...pose, fov: this.fov }
    this.href = href
    this.trail = trail
    this.gates = resolvedDoors(peer.doors, trail)
    this.occluded = false
    if (!replace) {
      this.maxIndex = ++this.index
      history.pushState(null, '', this.hash())
    }
    this.snapshot()
    this.stamp = performance.now()
    peer.lastUse = this.stamp
    this.enter(peer, reset)
    this.player.visit(peer, href)
    this.ui.arrival(peer, walking)
    this.trim()
  }
  // Start a visit at the current pose. The game treats every door as closed
  // until the next doors message.
  enter(peer, reset = false) {
    this.announced = '|'
    peer.activate(this.pose, { ...this.player.view(peer), doors: geometryOf(this.gates), reset })
    this.controls.configure(peer.controls, true)
  }
  // The game asked for different controls during its visit.
  recontrol(peer) {
    if (peer === this.current) this.controls.configure(peer.controls)
  }
  changed(peer) {
    if (peer !== this.current) return
    this.gates = resolvedDoors(peer.doors, this.trail)
    this.announced = null
  }
  present(peer, pose) {
    if (peer !== this.current) return
    this.previous = { ...this.pose }
    const walk = walkedThrough(this.gates, this.pose, pose)
    if (walk) {
      if (this.leave(walk.gate, walk.pose)) return
      // Stand the player back in front of a door that isn't open. A new visit
      // makes the game discard any frame it sent from the wrong side.
      this.previous = null
      this.hold(walk.gate, walk.pose)
      this.enter(peer)
      return
    }
    Object.assign(this.pose, { x: pose.x, y: pose.y, z: pose.z })
  }
  async request(peer, { method, visit, id, args }) {
    if (peer !== this.current || peer.phase !== 'active') return
    const reply = (more) => {
      if (peer === this.current && peer.visit === visit) peer.send({ type: 'response', id, ...more })
    }
    try {
      const value = await this.player.request(peer, method, args)
      reply({ value })
    } catch (error) {
      reply({
        error: error.message || 'Service unavailable.',
        ...(typeof error.code === 'string' ? { code: error.code } : {}),
      })
    }
  }
  failed(peer, reason) {
    this.peers.delete(peer.canonical)
    for (const d of this.gates)
      if (d.peer === peer) {
        delete d.peer
        d.error = reason
      }
    if (peer === this.current) {
      this.current = null
      this.controls.release()
      this.ui.failure(this.href, reason)
    }
  }
  cross(peer, { door, pose }) {
    if (peer !== this.current) return
    const gate = this.gates.find((d) => d.id === door)
    const valid =
      gate && atExit(pose, gate) && Math.hypot(pose.x - this.pose.x, pose.z - this.pose.z) <= 2.5
    if (valid && this.leave(gate, pose)) return
    // A stale or refused crossing leaves us on this side without starting
    // another visit.
    if (valid) this.hold(gate, pose)
    peer.send({ type: 'stay', pose: this.pose })
  }
  // Stand the player in front of a door that didn't let them through, and
  // stop them walking into it until it opens or they step away.
  hold(gate, pose) {
    Object.assign(this.pose, world({ ...local(pose, gate), z: 0.25 }, gate))
    this.held = gate.id
  }
  resist(controls) {
    const gate = this.gates.find((d) => d.id === this.held)
    const p = gate && local(this.pose, gate)
    const open = gate?.peer?.painted && gate.peer.phase === 'preview'
    if (!gate || open || p.z <= 0 || p.z > 0.6 || Math.abs(p.x) > 1.8) {
      this.held = null
      return controls
    }
    return againstDoor(controls, this.pose.yaw, gate)
  }
  // Hand over to the world behind a gate. Returns false if it isn't ready.
  leave(gate, pose) {
    if (!this.moving || this.busy || this.ui.paused()) return false
    if (!gate.peer?.painted || gate.peer.phase !== 'preview') {
      // A plain link needs a real click.
      if (gate.mode === 'link') this.ui.external(gate)
      if (gate.unsupported) this.ui.unsupported(gate.href, gate.unsupported)
      return false
    }
    const next = gate.peer
    const landing = arrive(pose, gate, gate.target)
    const trail = onward(this.trail, gate, this.current.canonical, gate.target)
    this.snapshot()
    this.activate(next, landing, { href: next.canonical + '#' + gate.target.id, trail, walking: true })
    return true
  }
  async prepare(gate) {
    gate.pending = true
    try {
      const target = address(gate.href)
      if (root(target.href) === this.current.canonical) throw Error('Use a local teleport inside one world.')
      const peer = await this.load(target.href)
      if (!this.gates.includes(gate)) return
      const door = peer.doors.find((d) => d.id === (target.hash.slice(1) || peer.entrance))
      if (!door) throw Error('Entrance not found.')
      gate.target = door
      gate.peer = peer
    } catch (error) {
      if (error instanceof Unsupported) gate.unsupported = error
      else gate.error = error.message
    } finally {
      gate.pending = false
    }
  }
  trim() {
    if (this.peers.size <= maxResidents) return
    const idle = [...this.peers.values()]
      .filter((p) => p.phase === 'idle' && p !== this.current)
      .sort((a, b) => (a.lastUse || 0) - (b.lastUse || 0))
    while (this.peers.size > maxResidents && idle.length) {
      const p = idle.shift()
      p.close()
      this.peers.delete(p.canonical)
      for (const d of this.gates) if (d.peer === p) delete d.peer
    }
  }
  compose(now, input, paused) {
    this.occluded = false
    const aspect = innerWidth / innerHeight
    // The last input is already in flight when the player lets go.
    const advancing = !paused && !!(input.forward || input.side)
    const steps = Number(advancing) + Number(this.advancing)
    this.advancing = advancing
    const visible = new Set(),
      open = [],
      views = []
    let layer = 5
    // Don't pay for a second renderer behind the camera. The one exception
    // is backing or strafing through an exit, which still needs a ready peer.
    const nearby = this.views(this.pose, this.gates, aspect)
      .filter(({ d, distance, clip }) => {
        if (clip) return true
        const angle = this.pose.yaw - d.yaw
        return distance < 3 && input.forward * Math.cos(angle) + input.side * Math.sin(angle) > 0.05
      })
      .slice(0, 2)
    for (const { d, clip, bounds } of nearby) {
      if (d.mode === 'link' || d.unsupported) {
        open.push(d.id)
        continue
      }
      if (!d.peer && !d.pending && !d.error && this.loading.size < 3) this.prepare(d)
      const p = d.peer
      if (!p || p.phase === 'closed' || visible.has(p)) continue
      visible.add(p)
      p.lastUse = now
      const eye = previewEye(this.pose, this.previous, d, steps)
      let crop = bounds
      if (eye !== this.pose && bounds) {
        // Cull against the larger opening at the predicted position.
        const ahead = []
        aperture(eye, d, aspect, ahead)
        crop = ahead.length ? ahead : null
      }
      const camera = through(eye, d, d.target)
      p.preview({ ...camera, near: nearPlane(camera, d.target) }, crop, paused)
      if (p.painted) open.push(d.id)
      // Keep the active game in front if it can render a transparent
      // opening with its own depth buffer. The browser still has to
      // separate two simultaneous destinations from one another.
      const shown = !!(p.painted && clip)
      const covers = clip === 'inset(0)'
      if (this.current.cutout && shown) views.push(d.id)
      const mask = covers || (this.current.cutout && nearby.length === 1) ? null : clip
      p.show(shown, mask, layer--)
      if (p.painted && covers) {
        this.occluded = true
        break
      }
    }
    for (const p of this.peers.values()) {
      if (p.phase === 'preview' && !visible.has(p)) p.suspend()
      if (['preview', 'active'].includes(p.phase) && now - p.lastSeen > 20000)
        p.fail(p.name + ' stopped responding.')
    }
    const announced = open.join(',') + '|' + views.join(',')
    if (this.current && announced !== this.announced) {
      this.current.send({ type: 'doors', doors: geometryOf(this.gates), open, views })
      this.announced = announced
    }
    this.near = nearby.find((g) => g.clip)?.d
    if (!this.loading.size) this.trim()
  }
  tick(now) {
    const dt = clamp((now - this.last) / 1000, 0, 0.1)
    this.last = now
    if (this.current && !document.hidden) {
      const paused = this.busy || this.ui.paused()
      const controls = this.controls.sample(dt, paused)
      if (!paused && now - this.savedAt > 1500 && this.lastMotion > this.savedAt) this.snapshot()
      this.pose.yaw = wrap(this.pose.yaw + controls.yaw)
      this.pose.pitch = clamp(this.pose.pitch + controls.pitch, -1.36, 1.36)
      this.pose.fov = this.fov
      const { yaw, pitch, fov } = this.pose
      if (controls.forward || controls.side) this.lastMotion = now
      // A car can coast through a door, but a game can't send an idle player away.
      this.moving = !paused && now - this.lastMotion < 3000
      this.current.send({
        type: 'input',
        ...this.resist(controls),
        yaw,
        pitch,
        fov,
        paused,
        occluded: this.occluded,
        action: this.action,
        inspect: this.inspect,
      })
      this.action = false
      this.compose(now, controls, paused)
      if (this.current) this.ui.update(this.current, this.near, now)
    }
    requestAnimationFrame((next) => this.tick(next))
  }
}
