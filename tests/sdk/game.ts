import {
  createDoor,
  doorURL,
  checkPlot,
  geometry,
  loadDistrict,
  signInWithDoor,
  unrealRows,
  type Manifest,
  type PlotKit,
  type Pose,
} from '@mwufi/door'
import { publicEntrance } from '@mwufi/door/links'

const manifest = {
  protocol: 'doorway/2',
  name: 'Our pier',
  runtime: './play/',
  requires: ['webgl2', 'gpu'],
  preview: { video: './flyby.mp4' },
  doors: [{ id: 'pier' }, { id: 'market', mode: 'link', href: 'https://friend.example/' }],
} satisfies Manifest

const destination = 'https://friend.example/?private=1#pier'
const href = doorURL(destination, 'https://visit.example')
if (href.includes('private') || !href.includes(encodeURIComponent(publicEntrance(destination))))
  throw Error('Unexpected viewer link')
const pose: Pose = geometry.entrance({ x: 0, y: 0, z: 0, yaw: 0 }, 62)
if (!geometry.validPose(pose)) throw Error('Invalid entrance pose')

// Compile the browser-only calls in a project with no engine or ambient types.
export async function frame(kit: PlotKit, draft: unknown) {
  const door = createDoor()
  door.ready({ engine: 'Canvas 2D', movement: 'Run' })
  door.on('enter', ({ pose, bag }) => door.present(pose, String(bag.length)))
  door.on('player', (profile) => profile?.name)
  door.addDoor(manifest.doors[1])
  const saved = await door.load<{ stars: number }>()
  await door.save({ stars: 1 }, 'main', saved.version)
  await door.collect({ id: 'pier', name: 'Pier', icon: 'wave' })
  const account = await signInWithDoor('https://provider.example').finish()
  const district = await loadDistrict('https://workshop.example/v1/projects/market', kit)
  const checked = checkPlot(kit, draft)
  if (checked.ok) unrealRows(checked.placements)
  else console.warn(checked.error.path)
  // @ts-expect-error Link doors need a destination.
  door.addDoor({ id: 'missing', mode: 'link' })
  // @ts-expect-error Poses must include the field of view.
  door.present({ x: 1, y: 2, z: 3, yaw: 0, pitch: 0 })
  return [account?.subject, district.assets.sign?.href, district.route[0]]
}
