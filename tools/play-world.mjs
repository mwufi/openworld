// Run the reference navigation and the Pier starter in a fresh local browser.
// Only the chosen game and its explicit asset origins reach the network.
import { starterFiles, starterManifest } from './create-world.mjs'
import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { local, withLocalViewer } from './local-viewer.mjs'

export async function playWorld(info, value, client, { software, assets, shots } = {}) {
  const game = local(value)
  const viewer = local(client).origin
  const id = game.hash.slice(1) || info.entrance
  if (!id || !info.doors.some((door) => door.id === id))
    throw Error('Choose a receiving door with #name or add an entrance to the manifest.')
  const partner = starterFiles(viewer)
  const pier = starterManifest(game.origin + '/')
  pier.doors[1].href = info.canonical + '#' + id
  partner['.well-known/door.json'] = JSON.stringify(pier)
  return withLocalViewer(info, { client: viewer, partner, software, assets }, async (page, other) => {
    const saved = []
    if (shots) {
      await mkdir(resolve(shots), { recursive: true })
      await page.exposeFunction('saveShot', async (name) => {
        const path = join(resolve(shots), name + '.png')
        await page.screenshot({ path })
        saved.push(path)
      })
    }
    const result = await page.evaluate(trip, { home: other + '/', game: info.canonical, id })
    if (result.error) throw Object.assign(Error(result.error), { step: result.step, checks: result.checks })
    return shots ? { ...result, shots: saved } : result
  })
}

// Runs in the test viewer. Keep this as a normal two-world crossing so the
// browser's rules for movement, return routes and camera placement apply.
async function trip({ home, game, id }) {
  const { Navigation } = await import('/browser/navigation.js')
  const { Player } = await import('/browser/player.js')
  const { local, through, wrap } = await import('/sdk/geometry.js')
  const player = new Player()
  player.authorize = async () => null
  const done = Promise.withResolvers()
  const checks = []
  // Stand still for each picture, then carry on.
  const picture = async (name) => window.saveShot?.(name).catch(() => {})
  let step,
    timer,
    engine,
    last,
    forward = 0,
    turn = 0
  const finish = (error) => {
    clearTimeout(timer)
    forward = 0
    done.resolve({ engine, entrance: id, checks: [...checks], ...(error ? { step, error } : {}) })
  }
  function next(name, tip, timeout = 12000) {
    if (step) checks.push(step)
    clearTimeout(timer)
    step = name
    timer = setTimeout(() => finish(typeof tip === 'function' ? tip() : tip), timeout)
  }
  const controls = {
    configure() {},
    release() {
      forward = turn = 0
    },
    sample() {
      const yaw = turn
      turn = 0
      return { forward, side: 0, lift: 0, pitch: 0, yaw }
    },
  }
  const ui = {
    loading() {},
    paused: () => false,
    update() {},
    failure: (_, reason) => finish(reason),
    unsupported: (_, error) => finish(error.message),
    external: () => finish('The return route opened an external link. Keep the arrival door available.'),
    arrival(peer, walking) {
      if (!walking) return
      controls.release()
      if (peer.canonical === game && step === 'crossing')
        next('arrival', 'Draw and present an active frame after the activate message.')
      else if (peer.canonical === home && step === 'return') {
        checks.push(step)
        finish()
      } else finish('Unexpected destination during the crossing.')
    },
  }
  const near = (a, b) =>
    ['x', 'y', 'z', 'pitch', 'fov', 'yaw'].every(
      (key) => Math.abs(key === 'yaw' ? wrap(a.yaw - b.yaw) : a[key] - b[key]) < 0.001,
    )
  class TestTrip extends Navigation {
    async prepare(gate) {
      // Never load a third game, including exits registered at runtime.
      if (this.current.canonical === home ? gate.id !== 'exit' : !gate.returning) {
        gate.error = 'Outside the test route.'
        return
      }
      await super.prepare(gate)
      if (!this.gates.includes(gate)) return
      if (gate.error || gate.unsupported) {
        finish(gate.error || gate.unsupported.message)
        return
      }
      if (step === 'handshake') {
        engine = gate.peer.engine
        next('preview', 'Draw the requested preview pose and call present even when the game is inactive.')
      }
    }
    present(peer, pose) {
      super.present(peer, pose)
      if (step === 'return' && peer.canonical === game && peer === this.current) {
        const gate = this.gates.find((d) => d.returning && d.id === id)
        if (gate) last = local(pose, gate)
      }
      if (peer.canonical === game && peer.phase === 'preview' && ['preview', 'camera'].includes(step)) {
        const exit = this.gates.find((gate) => gate.id === 'exit')
        if (!exit?.target || turn || !near(pose, through(this.pose, exit, exit.target))) return
        if (step === 'preview') {
          next(
            'camera',
            'Use the supplied camera for every preview. Check units, yaw, pitch and field of view.',
          )
          turn = 0.08
        } else {
          next('crossing', 'Keep reporting preview frames as the player approaches the doorway.')
          picture('1-through-the-door').then(() => {
            turn = -0.08
            forward = 1
          })
        }
      } else if (peer.canonical === game && peer.phase === 'active' && step === 'arrival') {
        const gate = this.gates.find((d) => d.returning && d.id === id)
        if (!gate) return finish('Keep the receiving entrance registered after activation.')
        const offset = local(pose, gate)
        if (offset.z < -0.01 || offset.z > 2 || Math.abs(offset.x) > 1.6)
          return finish('Place the player at the supplied arrival pose inside the receiving entrance.')
        last = offset
        next('return', () => {
          const at = (n) => n.toFixed(2)
          return (
            'Turn around and walk back through #' +
            id +
            '. Check collisions and movement. The player stopped ' +
            (last.z > 0 ? at(last.z) + ' m in front of the door' : at(-last.z) + ' m past the door') +
            ', ' +
            at(Math.abs(last.x)) +
            ' m to the side of its center (at most 1.6), with their eye ' +
            at(last.y) +
            ' m above its floor (0.3 to 4.7).'
          )
        })
        picture('2-inside').then(() => {
          turn = wrap(gate.yaw - this.pose.yaw)
          forward = 1
        })
      }
    }
  }
  const nav = new TestTrip({ stage: document.body, settings: { home }, player, controls, ui })
  next(
    'handshake',
    'Serve the game frame and call ready after it can draw. Check the console and embedding policy.',
    65000,
  )
  nav.start().catch((error) => finish(error.message))
  return done.promise
}
