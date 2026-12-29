import * as T from 'three'
import { prisms } from './beacon-trip.js'
import { tower } from './lighthouse-route.js'

const ring = new T.TorusGeometry(0.6, 0.033, 5, 32)
const jewel = new T.OctahedronGeometry(1)
const small = new T.OctahedronGeometry(0.058)
const gold = new T.MeshBasicMaterial({ color: 0xffdb73 })
const white = new T.MeshBasicMaterial({ color: 0xfffee6 })

function radiance(color, size) {
  const shape = document.createElement('canvas')
  shape.width = shape.height = 128
  const ctx = shape.getContext('2d')
  const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  glow.addColorStop(0, 'white')
  glow.addColorStop(0.17, '#ffffffaa')
  glow.addColorStop(0.51, '#ffffff33')
  glow.addColorStop(1, '#ffffff00')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, 128, 128)
  const sprite = new T.Sprite(
    new T.SpriteMaterial({
      map: new T.CanvasTexture(shape),
      color,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  sprite.scale.set(size, size, 1)
  return sprite
}

// Each gold ring faces the camera while its prism spins independently.
function makePrism(scene, item) {
  const group = new T.Group()
  const stone = new T.Mesh(
    jewel,
    new T.MeshLambertMaterial({
      color: item.color,
      emissive: item.color,
      emissiveIntensity: 0.36,
      flatShading: true,
    }),
  )
  stone.scale.set(0.33, 0.54, 0.33)
  const edge = new T.LineSegments(new T.EdgesGeometry(jewel), new T.LineBasicMaterial({ color: 0xfffee6 }))
  stone.add(edge)
  const frame = new T.Group()
  frame.add(new T.Mesh(ring, gold))
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    const glint = new T.Mesh(small, i % 3 === 0 ? gold : white)
    glint.position.set(0.7 * Math.cos(a), 0.7 * Math.sin(a), 0)
    glint.rotation.z = a
    if (i % 3 === 0) glint.scale.set(2.3, 1.3, 1.3)
    frame.add(glint)
  }
  group.add(stone, frame, radiance(item.color, 2.5))
  scene.add(group)
  return (t, p, found) => {
    group.visible = !(found & item.id) && Math.hypot(p.x - item.x, p.z - item.z) < 26
    if (!group.visible) return
    group.position.set(item.x, item.y + 1.46 + 0.12 * Math.sin(t * 2.5), item.z)
    frame.rotation.set(0, Math.atan2(p.x - item.x, p.z - item.z), t * 0.32, 'YXZ')
    stone.rotation.y = t * 1.84
  }
}

function beam(scene) {
  const group = new T.Group()
  const shape = new T.ConeGeometry(5.5, 52, 24, 1, true)
  shape.rotateZ(Math.PI / 2).translate(26, 0, 0)
  const cone = new T.Mesh(
    shape,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      uniforms: { intensity: { value: 0 } },
      vertexShader: `varying float power;
      void main() {
        power=uv.y*uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
      fragmentShader: `uniform float intensity;
      varying float power;
      void main() { gl_FragColor=vec4(1.,.74,.28,intensity*power); }`,
    }),
  )
  group.add(cone)
  const flare = radiance(0xffc248, 7)
  flare.position.x = 1.11
  group.add(flare)
  const orb = new T.Mesh(new T.SphereGeometry(0.34, 12, 8), white)
  orb.position.x = 0.94
  group.add(orb)
  group.position.set(tower.x, 9.14, tower.z)
  scene.add(group)
  return (t, eye, dusk) => {
    group.visible = dusk > 0
    if (!group.visible) return
    group.rotation.y = t * 0.53
    // Fade the glare on the catwalk so a passing beam cannot blind the viewer.
    const visibility = T.MathUtils.smoothstep(eye.distanceTo(group.position), 2, 13)
    cone.material.uniforms.intensity.value = dusk * (0.035 + 0.23 * visibility)
    flare.material.opacity = dusk * (0.19 + 0.72 * visibility)
  }
}

export function beaconArt(scene, sky, sea, sun, ambient) {
  const jewels = prisms.map((p) => makePrism(scene, p))
  const lantern = beam(scene)
  const colors = [
    [ambient.color, 0xfff9ed, 0xe5b7fc],
    [ambient.groundColor, 0xf3ac8d, 0x8a5890],
    [sun.color, 0xfff1d2, 0xffb664],
    [scene.fog.color, 0xfff5de, 0xffb399],
    [sea.material.color, 0x35c5d2, 0x355392],
  ].map(([target, day, night]) => [target, new T.Color(day), new T.Color(night)])
  let last
  return (t, eye, found, dusk, preview) => {
    for (const tick of jewels) tick(t, eye, preview ? 3 : found)
    lantern(t, eye, dusk)
    if (dusk === last) return
    last = dusk
    sky.material.uniforms.dusk.value = dusk
    for (const [target, day, night] of colors) target.lerpColors(day, night, dusk)
    ambient.intensity = 1.7 - dusk * 0.47
    sun.intensity = 2 - dusk * 0.39
  }
}
