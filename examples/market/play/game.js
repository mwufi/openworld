import * as T from 'three'
import { createDoor } from '../../../sdk/door.js'
import { loadDistrict } from '../../../sdk/workshop.js'
import { checkPlot } from '../../../sdk/plot.js'
import { walk, colliders } from './walk.js'
import { square } from './square.js'
import { localSign, signArt } from './art.js'
import kit from '../kit.json' with { type: 'json' }
import layout from '../layout.json' with { type: 'json' }

const door = createDoor()
const canvas = document.querySelector('canvas')
if (window === window.top) location.replace('../')
else
  start().catch((error) => {
    console.warn('Market could not start.', error.message)
    door.fail()
  })

async function start() {
  const { project, bundled } = await fetch('../game.json', {
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
  }).then((r) => r.json())
  let district, art
  if (bundled) {
    // The exported site has no provider dependency, even on a fresh device.
    const trusted = { ...kit, revision: bundled.revision }
    const result = checkPlot(trusted, bundled.layout)
    if (!result.ok) throw Error(result.error.message)
    district = { ...result, kit: trusted, layout: bundled.layout, revision: bundled.revision }
    art = bundled.sign ? localSign(bundled.sign) : null
  } else {
    district = await loadDistrict(project, kit).catch(() => ({
      kit,
      layout,
      ...checkPlot(kit, layout),
      fallback: true,
      assets: {},
    }))
    art = district.assets.sign ? await signArt(district.assets.sign).catch(() => null) : null
  }
  const blocks = colliders(kit, district.layout)
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.setClearColor(0x191237, 1)
  const clip = new T.Plane()
  renderer.clippingPlanes = [clip]
  const camera = new T.PerspectiveCamera(62, 1, 0.013, 140)
  const { scene, gems, openings, animate } = square(district, art)
  let last = 0,
    clock = 0,
    festival = false,
    previous = '',
    lastDraw = 0,
    found = 0,
    awarded = false,
    scale = 0
  const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches
  const reset = () => {
    found = 0
    festival = awarded = false
    for (const gem of gems) gem.visible = true
    previous = ''
  }
  door.on('reset', reset)
  door.on('enter', () => (previous = ''))
  window.addEventListener('resize', () => {
    previous = ''
    scale = 0
  })
  function render(now) {
    requestAnimationFrame(render)
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    if (!door.visible) return
    const active = door.active && !door.paused
    const pose = active ? walk(door.pose, door.axes, dt, blocks, door.open) : door.pose
    if (active) {
      if (door.action) {
        festival = !festival
        door.action = false
      }
      if (!quiet) clock += dt
      for (const m of gems)
        if (m.visible && Math.hypot(m.position.x - pose.x, m.position.z - pose.z) < 0.65) {
          m.visible = false
          found++
          if (found === gems.length) {
            festival = true
            if (!awarded) {
              awarded = true
              door.collect({ id: 'paper-lantern', name: 'Market lantern', icon: 'moon' }).catch(() => {})
            }
          }
        }
    }
    const { x, y, z, yaw, pitch, fov } = pose
    const visible = [door.hasView('rally'), door.hasView('station')]
    const covered = door.occluded && visible.some(Boolean)
    if (canvas.hidden !== covered) canvas.hidden = covered
    const crop = door.active ? null : door.bounds
    const key = [x, y, z, yaw, pitch, fov, ...visible, door.active, found, festival, crop].join('/')
    const changed = key !== previous
    const target = door.active ? (dt > 0.065 && changed ? 0.73 : 1) : 0.61
    const size = target < scale || !scale || (target > scale && !changed) ? target : scale
    if (!covered && (changed || scale !== size || (active && !quiet && now - lastDraw > 42))) {
      if (scale !== size) {
        scale = size
        const ratio = Math.min(1.4, devicePixelRatio, Math.sqrt(1050000 / (innerWidth * innerHeight))) * size
        renderer.setSize(
          Math.max(1, Math.round(innerWidth * ratio)),
          Math.max(1, Math.round(innerHeight * ratio)),
          false,
        )
      }
      previous = key
      lastDraw = now
      animate(clock, festival)
      camera.position.set(x, y, z)
      camera.rotation.set(pitch, yaw, 0, 'YXZ')
      camera.fov = fov
      camera.aspect = innerWidth / innerHeight
      camera.updateProjectionMatrix()
      // Never show the back of the receiving gate through an active portal.
      const near = door.active ? -1 : z < 5 ? 0 : 1
      if (near === 0) clip.setComponents(0, 0, 1, 1.999)
      else if (near === 1) clip.setComponents(0, 0, -1, 11.999)
      else clip.setComponents(0, 0, 1, 10000)
      openings.forEach(({ cut, veil }, i) => {
        cut.visible = visible[i]
        veil.visible = !visible[i] && i !== near
      })
      renderer.setScissorTest(!!crop)
      if (crop) {
        const [l, t, r, b] = crop
        const { width: w, height: h } = canvas
        renderer.setScissor(
          Math.floor(w * l) - 2,
          Math.floor(h * (1 - b)) - 2,
          Math.ceil(w * (r - l)) + 4,
          Math.ceil(h * (b - t)) + 4,
        )
      }
      renderer.render(scene, camera)
    }
    door.present(
      pose,
      (district.fallback ? 'Built-in layout' : 'v' + district.revision) + ' · ' + found + '/3 gems',
      festival ? 'Calm' : 'Festival',
    )
  }
  requestAnimationFrame(render)
  door.ready({
    engine: 'Three.js',
    composite: 'cutout',
    action: 'Festival',
    hint: bundled
      ? 'Follow the lights. Collect three gems to start the festival.'
      : 'Follow the lights to Neon Rally. Collect all three gems for a lantern.',
  })
}
