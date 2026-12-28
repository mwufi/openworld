import * as T from 'three'
import { archCutout } from '../sdk/arch.js'

export function openings(scene, plan) {
  const template = archCutout(T)
  const gates = [scene, plan].map((world) =>
    [0, 12].map((z) => {
      const mesh = template.clone()
      mesh.position.z = z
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
