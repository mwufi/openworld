import { protocol, short, portal, maxDoors } from './manifest.js'
import { validPose } from '../sdk/geometry.js'
import { parseControls } from './actions.js'

const canLock = !!globalThis.Element?.prototype.requestPointerLock

// A world always talks to the browser over its own MessagePort. The parent
// never imports game code. Only a game's own guest-only viewer can embed self.
export class Peer {
  constructor(info, browser) {
    Object.assign(this, info)
    this.browser = browser
    this.phase = 'loading'
    this.visit = 0
    this.stats = ''
    this.lastSeen = performance.now()
    this.ready = new Promise((resolve, reject) => {
      this.resolve = resolve
      this.reject = reject
    })
    const el = (this.frame = document.createElement('iframe'))
    el.title = this.name
    el.tabIndex = -1
    el.inert = true
    el.referrerPolicy = 'origin'
    el.sandbox = 'allow-scripts allow-same-origin'
    el.allow = "camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'; fullscreen 'none'"
    el.onload = () => {
      if (this.phase === 'closed') return
      if (this.port) return this.fail('The game page navigated away.')
      const channel = new MessageChannel()
      this.port = channel.port1
      this.port.onmessage = (event) => this.receive(event.data)
      el.contentWindow.postMessage({ type: 'connect', protocol }, this.origin, [channel.port2])
    }
    el.src = this.runtime
    this.show(false)
    browser.stage.append(el)
    this.deadline = setTimeout(() => this.fail('No response from ' + this.name + '.'), 60000)
  }
  send(m) {
    this.port?.postMessage({ ...m, visit: this.visit })
  }
  show(on, clip = null, layer = 1) {
    if (this.shown === on && this.clip === clip && this.layer === layer) return
    this.shown = on
    this.clip = clip
    this.layer = layer
    // An offscreen frame must still get its first animation frame to start.
    Object.assign(this.frame.style, {
      zIndex: String(layer),
      opacity: on ? '1' : '0',
      clipPath: clip || 'none',
    })
  }
  suspend() {
    this.show(false)
    if (!['active', 'preview'].includes(this.phase)) return
    this.phase = 'idle'
    this.visit++
    this.send({ type: 'suspend' })
  }
  preview(pose, bounds, paused) {
    if (this.phase === 'active' || this.phase === 'closed') return
    if (this.phase !== 'preview') {
      this.visit++
      this.phase = 'preview'
      this.painted = false
      this.lastSeen = performance.now()
    }
    this.send({ type: 'preview', pose, bounds, paused })
  }
  activate(pose, options) {
    this.phase = 'active'
    this.action = this.defaultAction
    this.visit++
    this.painted = false
    this.lastSeen = performance.now()
    this.request(this.wanted)
    this.send({ type: 'activate', pose, ...options })
    this.show(true, null, this.cutout ? 8 : 2)
  }
  request(raw) {
    this.asked = JSON.stringify(raw)
    this.controls = parseControls(raw, canLock)
  }
  receive(m) {
    if (this.phase === 'closed' || !m || typeof m !== 'object') return
    if (m.type === 'error') return this.fail(this.name + ' could not start.')
    if (this.phase === 'loading') {
      if (m.type !== 'ready' || m.protocol !== protocol) return this.fail('Expected Doorway v2.')
      try {
        this.engine = m.engine === undefined ? 'Web' : short(m.engine)
        this.movement = m.movement ? short(m.movement, 14) : 'Walk'
        this.defaultAction = this.action = m.action ? short(m.action) : ''
        this.inspect = m.inspect ? short(m.inspect) : ''
        this.flight = m.flight === true
        this.cutout = m.composite === 'cutout'
        this.hint = m.hint ? short(m.hint, 90) : ''
        this.wanted = m.controls
      } catch {
        return this.fail('Invalid game information.')
      }
      this.phase = 'idle'
      clearTimeout(this.deadline)
      this.resolve(this)
      return
    }
    if (['register', 'remove'].includes(m.type)) {
      try {
        if (m.type === 'register') {
          const d = portal(m.door, this.canonical)
          const rest = this.doors.filter((x) => x.id !== d.id)
          if (rest.length >= maxDoors) return
          this.doors = [...rest, d]
        } else this.doors = this.doors.filter((d) => d.id !== m.id)
        this.browser.changed(this)
      } catch {
        /* Ignore invalid announcements. */
      }
      return
    }
    if (m.visit !== this.visit || !['active', 'preview'].includes(this.phase)) return
    const active = this.phase === 'active'
    // The visit already says which kind of frame this is. An explicit flag
    // has to agree with it.
    if (m.type === 'frame' && validPose(m.pose) && (m.active ?? active) === active) {
      this.lastSeen = performance.now()
      this.painted = true
      this.stats = typeof m.stats === 'string' ? m.stats.slice(0, 96) : ''
      if (active) {
        this.action = this.defaultAction
        if (m.action) {
          try {
            this.action = short(m.action, 18)
          } catch {
            // A malformed hint must not interrupt play.
          }
        }
        // A game may repeat its request in every frame. Only act on a change.
        if (m.controls !== undefined && JSON.stringify(m.controls) !== this.asked) {
          this.request(m.controls)
          this.browser.recontrol(this)
        }
      }
      this.browser.present(this, m.pose)
    } else if (active) {
      if (m.type === 'cross') this.browser.cross(this, m)
      if (m.type === 'request' && Number.isSafeInteger(m.id)) this.browser.request(this, m)
    }
  }
  fail(reason) {
    this.close(reason)
    this.browser.failed(this, reason)
  }
  close(reason = 'World closed.') {
    if (this.phase === 'closed') return
    this.phase = 'closed'
    clearTimeout(this.deadline)
    this.reject(new Error(reason))
    this.port?.close()
    this.frame.remove()
  }
}
