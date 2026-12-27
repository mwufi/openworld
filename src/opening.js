import * as T from 'three'
import { spring, width } from '../sdk/geometry.js'

// Write transparency and depth together. Nearer leaves, stones and
// particles pass the depth test. The sky and distant scenery fail it.
export function openings(scene, plan) {
  const radius = width / 2
  const arch = new T.Shape()
  arch.moveTo(-radius, 0)
  arch.lineTo(radius, 0)
  arch.lineTo(radius, spring)
  arch.absarc(0, spring, radius, 0, Math.PI, false)
  arch.closePath()
  const geometry = new T.ShapeGeometry(arch, 24)
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    blending: T.NoBlending,
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'void main(){ gl_FragColor = vec4(0.0); }',
  })
  const gates = [scene, plan].map((world) =>
    [0, 12].map((z) => {
      const mesh = new T.Mesh(geometry, material)
      mesh.position.z = z
      mesh.visible = false
      mesh.renderOrder = -1
      world.add(mesh)
      return mesh
    }),
  )
  return (blueprint, garden, sunset) => {
    const [north, south] = gates[blueprint ? 1 : 0]
    north.visible = garden
    south.visible = sunset
  }
}
