import * as T from 'three'
import { readDistrict } from './district.js'
import { market } from './project.js'
import { plotGroup } from './sdk/three.js'
import { canvasMap, signArt } from './art.js'
import { models } from './models.js'

export { linkZone } from './sdk/three.js'

// Turn an approved placement into one group. Add that group at your plot's
// northwest anchor. Your game supplies the ground, lights, controls and physics.
export async function createDistrict({ factories, ...options } = {}) {
  const data = await readDistrict(options)
  const { kit, layout, assets, revision, source, placements, route } = data
  const group = new T.Group()
  group.name = kit.plot
  group.userData = { revision, source, placements, route }
  if (factories || !market) {
    group.add(plotGroup(T.Group, kit, layout, factories || blocks(kit)))
  } else {
    const art = models(group)
    art.staticWorld.add(plotGroup(T.Group, kit, layout, art.factories))
    if (assets.sign) {
      const map = source === 'bundled' ? localSign(assets.sign) : await signArt(assets.sign).catch(() => null)
      art.sign(map)
    }
    art.finish()
  }
  return group
}

function localSign({ width, height, rgba }) {
  const map = canvasMap(width, height, (ctx) => {
    const bytes = Uint8ClampedArray.from(atob(rgba), (c) => c.charCodeAt(0))
    ctx.putImageData(new ImageData(bytes, width, height), 0, 0)
  })
  map.magFilter = T.NearestFilter
  return map
}

// For a new kit, replace these blocks with your own map of local constructors.
// Each model faces -Z. Its floor pivot sits at the center of the footprint.
function blocks(kit) {
  const colors = [0xf59291, 0x94eee4, 0xd3aeff, 0xffcd69, 0xff7798]
  const cube = new T.BoxGeometry()
  return Object.fromEntries(
    kit.pieces.map(({ id, width, depth }, i) => {
      const material = new T.MeshLambertMaterial({ color: colors[i % colors.length] })
      return [
        id,
        () => {
          const block = new T.Mesh(cube, material)
          const h = kit.meters * (0.75 + (i % 4) * 0.14)
          block.scale.set((width - 0.05) * kit.meters, h, (depth - 0.05) * kit.meters)
          block.position.y = h / 2
          const anchor = new T.Group()
          anchor.add(block)
          return anchor
        },
      ]
    }),
  )
}
