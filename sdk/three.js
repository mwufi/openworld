import { checkPlot } from './plot.js'
import { doorURL } from './links.js'

// Attach to any existing Object3D. Let the game choose when to show its
// interaction button. Only a player gesture should open the link.
export function linkZone(object, destination, { viewer, reach = 2 } = {}) {
  if (!object?.isObject3D || !Number.isFinite(reach) || reach <= 0)
    throw Error('Supply a door object and a positive interaction radius.')
  const center = object.position.clone()
  return {
    href: doorURL(destination, viewer),
    near(worldPosition) {
      return object.getWorldPosition(center).distanceToSquared(worldPosition) <= reach * reach
    },
  }
}

// Pass Three's Group constructor from the game. No extra engine copy or renderer.
// A factory returns a fresh, north-facing Object3D with a centered floor pivot.
export function plotGroup(Group, kit, layout, factories) {
  const result = checkPlot(kit, layout)
  if (!result.ok) throw Object.assign(new Error(result.error.message), result.error)
  for (const { piece } of result.placements) {
    if (!Object.hasOwn(factories, piece) || typeof factories[piece] !== 'function')
      throw Error('No local factory for ' + piece + '.')
  }
  const group = new Group()
  for (const { piece, x, z, turn } of result.placements) {
    const model = factories[piece]()
    if (!model?.isObject3D || model.parent) throw Error('Return a new object for ' + piece + '.')
    const pivot = new Group()
    pivot.name = piece
    pivot.position.set(x, 0, z)
    pivot.rotation.y = (-turn * Math.PI) / 2
    pivot.add(model)
    group.add(pivot)
  }
  return group
}
