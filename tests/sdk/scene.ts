import { Group, Vector3 } from 'three'
import { archCutout } from '@mwufi/door/arch'
import { linkZone, plotGroup } from '@mwufi/door/three'
import { checkPlot, type PlotKit, type Layout } from '@mwufi/door'

const arch = archCutout()
const root = new Group()
root.add(arch)
root.position.x = 5
const zone = linkZone(arch, 'https://friend.example/')
if (arch.visible || zone.near(new Vector3()) || !zone.near(new Vector3(5, 0, 0)))
  throw Error('Expected a hidden arch and a zone in world coordinates')

export function add(kit: PlotKit, layout: Layout) {
  const result = checkPlot(kit, layout)
  if (!result.ok) throw Error(result.error.message)
  const objects = Object.fromEntries(kit.pieces.map(({ id }) => [id, () => new Group()]))
  const models: Group = plotGroup(Group, kit, layout, objects)
  // @ts-expect-error Interaction zones need a Three.js object.
  if (false) linkZone(1, 'https://friend.example/')
  return models.children.length
}
