import * as T from 'three'
import { createDistrict } from './door/three.js'
import { snapshot } from './door/project.js'

const { kit, name, revision } = snapshot
const $ = (selector) => document.querySelector(selector)
$('h1').textContent = name
document.title = name + ' · Door'
$('#version').textContent = 'Version ' + revision
$('#state').textContent =
  kit.columns + ' × ' + kit.rows + ' grid · ' + snapshot.layout.items.length + ' pieces'
start().catch(() => {
  $('#error').textContent = 'The 3D preview needs WebGL 2. You can still open District.json in Workshop.'
})

async function start() {
  const canvas = $('canvas')
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera()
  const district = await createDistrict({ source: 'bundled' })
  const { columns, rows, meters: m } = kit
  const w = columns * m,
    d = rows * m
  const target = new T.Vector3((w - m) / 2, m * 0.56, (d - m) / 2)
  const radius = Math.hypot(w, d)
  const moon = new T.DirectionalLight(0xffc6ae, 2.15)
  moon.position.set(7, 14, 5)
  scene.add(district, new T.HemisphereLight(0xfbe6ff, 0x9665b1, 1.82), moon)
  const box = new T.BoxGeometry()
  const ground = new T.Mesh(box, new T.MeshLambertMaterial({ color: 0x29223e }))
  ground.position.set(target.x, -m * 0.23, target.z)
  ground.scale.set(w + 0.16 * m, 0.35 * m, d + 0.16 * m)
  const trim = new T.Mesh(box, new T.MeshBasicMaterial({ color: 0xf58998 }))
  trim.position.set(target.x, -m * 0.25, target.z)
  trim.scale.set(w + 0.18 * m, 0.026 * m, d + 0.18 * m)
  const tiles = new T.InstancedMesh(box, new T.MeshLambertMaterial(), columns * rows)
  const path = new Set(district.userData.route.map(([x, z]) => z * columns + x))
  const matrix = new T.Matrix4().makeScale(m * 0.977, m * 0.1, m * 0.977)
  for (let i = 0; i < columns * rows; i++) {
    const x = i % columns,
      z = Math.floor(i / columns)
    const end = [kit.entry, kit.exit].some(([a, b]) => x === a && z === b)
    tiles.setMatrixAt(i, matrix.setPosition(x * m, -m * 0.05, z * m))
    tiles.setColorAt(
      i,
      new T.Color(end ? 0x89fddc : path.has(i) ? 0x8c78ad : (x + z) % 2 ? 0x4e486e : 0x544c76),
    )
  }
  scene.add(tiles, ground, trim)

  let yaw, tilt, zoom, drag
  function draw() {
    tilt = T.MathUtils.clamp(tilt, 0.14, 1.49)
    zoom = T.MathUtils.clamp(zoom, 0.5, 3)
    const ratio = innerWidth / innerHeight
    const half = (Math.max(0.62, 0.56 / ratio) * radius) / zoom
    const eye = new T.Vector3().setFromSphericalCoords(radius * 2, Math.PI / 2 - tilt, yaw)
    camera.position.copy(target).add(eye)
    camera.lookAt(target)
    Object.assign(camera, {
      left: -half * ratio,
      right: half * ratio,
      top: half,
      bottom: -half,
      near: 0,
      far: radius * 6,
    })
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
  }
  function resize() {
    renderer.setPixelRatio(Math.min(2, devicePixelRatio, Math.sqrt(3500000 / (innerWidth * innerHeight))))
    renderer.setSize(innerWidth, innerHeight, false)
    draw()
  }
  function reset() {
    yaw = -0.71
    tilt = 0.62
    zoom = 1
    resize()
  }
  $('button').onclick = reset
  window.onresize = resize
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, y: e.clientY, yaw, tilt }
  }
  canvas.onlostpointercapture = () => {
    drag = null
  }
  canvas.onpointermove = (e) => {
    if (!drag) return
    yaw = drag.yaw - (e.clientX - drag.x) * 0.008
    tilt = drag.tilt + (e.clientY - drag.y) * 0.007
    draw()
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    zoom *= Math.exp(-0.001 * e.deltaY)
    draw()
  }
  canvas.onkeydown = (e) => {
    if (e.key === 'ArrowLeft') yaw += 0.14
    else if (e.key === 'ArrowRight') yaw -= 0.14
    else if (e.key === 'ArrowUp') tilt += 0.1
    else if (e.key === 'ArrowDown') tilt -= 0.1
    else if (e.key === '+' || e.key === '=') zoom *= 1.1
    else if (e.key === '-') zoom /= 1.1
    else return
    e.preventDefault()
    draw()
  }
  reset()
  canvas.dataset.ready = 'true'
}
