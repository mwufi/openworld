import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Group, Raycaster, Vector3 } from 'three'
import { harborFloor } from '../coast/src/harbor-floor.js'
import { buildHarbor } from '../coast/src/harbor.js'
import { buildLighthouse, makeLift } from '../coast/src/lighthouse.js'
import { gallery, landing, lighthouseFloor } from '../coast/src/lighthouse-route.js'

const harbor = new Group()
buildHarbor(harbor)
harbor.updateMatrixWorld()

test('the harbor can be baked into the coast and traced in blueprint mode', () => {
  for (const part of harbor.children) {
    assert.ok(part.isMesh && part.material.isMeshLambertMaterial)
    assert.ok(!part.material.transparent && !part.material.map)
    assert.ok(part.matrixWorld.elements.every(Number.isFinite))
    const { position, normal } = part.geometry.attributes
    assert.equal(position.count, normal.count)
    assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite))
  }
})

test('the walking surface follows the rendered deck and clears the market and café', () => {
  // Cast from above the player's head. Furniture, flowers and rigging
  // protruding into a walking route would be hit before the ground.
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, 2.1)
  const bounds = harbor.children.map((part) => ({ part, box: new Box3().setFromObject(part, true) }))
  for (let ix = 46; ix <= 182; ix++) {
    const x = ix / 5
    const strip = bounds.filter(({ box }) => box.min.x <= x && x <= box.max.x)
    for (let iz = -46; iz < 90; iz++) {
      const z = iz / 5
      const y = harborFloor(x, z)
      if (y === null) continue
      ray.ray.origin.set(x, y + 2, z)
      const nearby = strip.filter(({ box }) => box.min.z <= z && z <= box.max.z).map(({ part }) => part)
      const [hit] = ray.intersectObjects(nearby, false)
      assert.ok(hit && Math.abs(hit.point.y - y) < 0.09, `No clear footing at (${x}, ${z})`)
    }
  }
})

test('the lighthouse bridge and gallery have a clear, solid floor', () => {
  const island = new Group()
  buildLighthouse(island)
  island.add(makeLift((group) => group))
  island.updateMatrixWorld()
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, 2.11)
  const bounds = island.children.map((part) => ({ part, box: new Box3().setFromObject(part, true) }))
  for (const upstairs of [false, true]) {
    island.children.at(-1).position.y = upstairs ? gallery : landing
    island.updateMatrixWorld()
    for (let ix = -14; ix < 79; ix++) {
      const x = ix / 5
      const strip = bounds.filter(({ box }) => box.min.x <= x && x <= box.max.x)
      for (let iz = 90; iz < 163; iz++) {
        const z = iz / 5
        const y = lighthouseFloor(x, z, upstairs)
        if (y === null) continue
        const nearby = strip.filter(({ box }) => box.min.z <= z && z <= box.max.z).map(({ part }) => part)
        ray.ray.origin.set(x, y + 2, z)
        const [hit] = ray.intersectObjects(nearby, true)
        assert.ok(
          hit && Math.abs(hit.point.y - y) < 0.09,
          `No footing at ${x}, ${y}, ${z}. Hit ${hit?.point.y}`,
        )
      }
    }
  }
})
