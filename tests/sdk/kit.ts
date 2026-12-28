import { Group, Scene } from 'three'
import { createDistrict } from './door/three.js'
import { readDistrict, snapshot } from './door/district.js'

const data = await readDistrict({ source: 'bundled' })
if (data.source === 'bundled') {
  if (data.assets.sign?.rgba !== 'AQIDBA==') throw Error('Expected local pixels')
} else {
  data.assets.sign?.href.toUpperCase()
  throw Error('Tried to use an online texture')
}

const factories = Object.fromEntries(snapshot.kit.pieces.map(({ id }) => [id, () => new Group()]))
const block = await createDistrict({ source: 'bundled', factories })
const scene = new Scene()
scene.add(block)
export const count: number = block.userData.placements.length
export const revision: number = block.userData.revision
if (!block.userData.route.length || block.userData.source !== 'bundled') throw Error('Missing route')
if (false) {
  // @ts-expect-error An unknown source must fail type checking.
  await createDistrict({ source: 'automatic' })
}
