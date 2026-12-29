;(() => {
  const $ = (id) => document.getElementById(id)
  const game = joinDoorway()
  const canvas = $('game')
  const start = { ...game.pose }
  const keys = new Set()
  let last = performance.now()
  let first = true

  function resize() {
    const scale = Math.min(devicePixelRatio, 1.55, Math.sqrt(2073600 / (innerWidth * innerHeight)))
    canvas.width = Math.round(innerWidth * scale)
    canvas.height = Math.round(innerHeight * scale)
    if (!game.embedded)
      game.pose.fov = Math.min(
        96,
        Math.max(62, (360 / Math.PI) * Math.atan((0.46 * innerHeight) / innerWidth)),
      )
  }
  resize()
  addEventListener('resize', resize)
  // Direct visitors use the garden's own controller. Embedded visitors use
  // semantic commands from the link, never raw keystrokes from another site.
  if (!game.embedded) {
    $('solo').hidden = false
    $('drop').onclick = () => {
      game.action = true
    }
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.repeat) return
        keys.add(e.code)
        if (e.code === 'Space') e.preventDefault()
        if (e.code === 'KeyE') game.action = true
        if (e.code === 'KeyV') game.inspect = !game.inspect
        if (e.code === 'KeyT') game.pose.yaw += Math.PI
        if (e.code === 'KeyR') {
          game.reset = true
          game.star = false
          game.pose = { ...start, fov: game.pose.fov }
        }
      },
      true,
    )
    window.addEventListener('keyup', (e) => keys.delete(e.code), true)
    window.addEventListener('blur', () => keys.clear())
    const look = $('look')
    look.onpointerdown = (e) => look.setPointerCapture(e.pointerId)
    look.onpointermove = (e) => {
      if (!look.hasPointerCapture(e.pointerId)) return
      game.pose.yaw -= e.movementX * 0.003
      game.pose.pitch = Math.min(1.36, Math.max(-1.36, game.pose.pitch - e.movementY * 0.003))
    }
  }
  const key = (k) => Number(keys.has(k))
  window.doorway = {
    sample() {
      const now = performance.now()
      const dt = Math.max(0, Math.min(0.1, (now - last) * 0.001))
      last = now
      if (!game.embedded) {
        game.axes = {
          forward: key('KeyW') - key('KeyS'),
          side: key('KeyD') - key('KeyA'),
          lift: key('Space') - Math.max(key('ShiftLeft'), key('ShiftRight')),
        }
        game.pose.yaw += (key('ArrowLeft') - key('ArrowRight')) * dt * 1.95
      }
      const sample = {
        ...game.pose,
        ...game.axes,
        dt,
        drawMode: 2,
        gardenStart: false,
        inside: game.inside,
        hasStar: game.star,
        action: game.action,
        inspect: game.inside && game.inspect,
        reset: game.reset,
        embedded: game.embedded,
      }
      game.action = game.reset = false
      return sample
    },
    present(x, y, z, star, version, bodies, contacts, marbles) {
      if (first) {
        first = false
        $('loading').hidden = true
        $('version').textContent = 'Godot ' + version + ' · WebAssembly'
      }
      const stats =
        bodies + ' RigidBody3D · ' + contacts + ' contacts' + (marbles ? ' · ' + marbles + ' 2D' : '')
      if (!game.embedded) $('physics').textContent = stats + (star ? ' · ★' : '')
      game.present(
        { name: 'Sky Garden', engine: 'Godot ' + version, action: 'Crystal rain', flight: true },
        { ...game.pose, x, y, z },
        star,
        stats,
      )
    },
  }
  function fail(error) {
    console.error(error)
    game.fail()
    $('loading').hidden = false
    $('loading').textContent = 'Sky Garden couldn’t start. Check WebGL 2 and reload.'
  }
  try {
    new Engine({
      canvas,
      executable: 'world',
      canvasResizePolicy: 0,
      focusCanvas: false,
      persistentPaths: [],
      onExit: () => fail('Godot stopped'),
    })
      .startGame()
      .catch(fail)
  } catch (e) {
    fail(e)
  }
})()
