import test from 'node:test'
import assert from 'node:assert/strict'
import { Plane, Box3, Vector3, BufferGeometry, Float32BufferAttribute, PerspectiveCamera } from 'three'
import { behindArch, belowTerrace, previewNear, visibility, viewCuller } from '../coast/src/visibility.js'

const box = (x, y, z, size = 0.25) =>
  new Box3(new Vector3(x - size, y - size, z - size), new Vector3(x + size, y + size, z + size))
test('only scenery fully hidden behind the arched opening can disappear', () => {
  const eye = new Vector3(0, 1.6, 6)
  assert.ok(behindArch(box(0, 1.5, 13), eye, 12))
  assert.ok(behindArch(box(0, 1.5, -1), eye, 0))
  assert.ok(!behindArch(box(0, 1.5, 11), eye, 12))
  assert.ok(!behindArch(box(0, 1.5, 12), eye, 12))
  assert.ok(!behindArch(box(1.85, 1, 12.4), eye, 12))
  assert.ok(!behindArch(box(1.55, 4.5, 12.5), eye, 12))
  assert.ok(!behindArch(box(0, 0, 12.5), eye, 12))
})
test('a turn restores geometry outside the previous view and a closed door stops occluding', () => {
  const g = new BufferGeometry()
  const triangle = (z) => [0, 1, z, 0.5, 1, z, 0, 2, z]
  g.setAttribute('position', new Float32BufferAttribute([...triangle(-1), ...triangle(1), ...triangle(9)], 3))
  const filter = visibility(g, [3, 6, 9])
  const cull = viewCuller()
  const camera = new PerspectiveCamera(65, 1, 0.01, 100)
  camera.position.set(0, 1.6, 4)
  function list(plane) {
    cull(camera, plane, [filter])
    return Array.from(g.index.array.slice(0, g.drawRange.count))
  }
  assert.deepEqual(list(0), [3, 4, 5])
  assert.deepEqual(list(null), [0, 1, 2, 3, 4, 5])
  camera.rotation.y = Math.PI
  assert.deepEqual(list(12), [6, 7, 8])
})

test('water behind the terrace can be skipped, but never the visible sea beyond it', () => {
  const eye = new Vector3(0, 1.6, 4)
  assert.ok(belowTerrace(box(5, -3.9, 5), eye))
  assert.ok(!belowTerrace(box(38, -3.9, 5), eye))
  assert.ok(!belowTerrace(box(4, 0, 9), eye))
})

test('a preview crops the culling frustum without shifting the camera', () => {
  const camera = new PerspectiveCamera(90, 1, 0.01, 100)
  const projection = camera.projectionMatrix.clone()
  const cull = viewCuller()
  const center = box(0, 0, -10)
  const corner = box(7, 7, -10)
  const visible = []
  const filter = (f) => visible.push([f.intersectsBox(center), f.intersectsBox(corner)])
  cull(camera, null, [filter], [0.7, 0.0, 1, 0.25])
  cull(camera, null, [filter], [0.38, 0.3, 0.65, 0.72])
  cull(camera, null, [filter], null)
  assert.deepEqual(visible, [
    [false, true],
    [true, false],
    [true, true],
  ])
  assert.ok(camera.projectionMatrix.equals(projection))
})

test('a live preview rejects scenery between a virtual camera and the entrance', () => {
  const camera = new PerspectiveCamera(70, 1.4, 0.015, 310)
  const testDirection = (z, yaw, normal, distance, nearSide, farSide) => {
    camera.position.set(0, 1.6, z)
    camera.rotation.y = yaw
    const plane = new Plane(new Vector3(0, 0, normal), distance)
    let results = []
    viewCuller()(
      camera,
      null,
      [
        (f) => {
          results = [nearSide, farSide].map((depth) => f.intersectsBox(box(0, 1.6, depth)))
        },
      ],
      null,
      plane,
    )
    assert.deepEqual(results, [false, true])
  }
  testDirection(32, 0, -1, 12, 18, 7)
  testDirection(-14, Math.PI, 1, 0, -6, 3)
})

test('the closest preview corner always leaves the entrance visible', () => {
  for (const aspect of [0.5, 1, 2.4]) {
    for (const fov of [62, 96]) {
      const half = Math.tan((fov * Math.PI) / 360)
      const distance = 3
      const near = previewNear(12 + distance, fov, aspect)
      assert.ok(near > 0.5)
      assert.equal(near, previewNear(-distance, fov, aspect))
      for (const x of [-aspect, 0, aspect])
        for (const y of [-1, 0, 1]) {
          assert.ok(Math.hypot(x * near * half, y * near * half, near) <= distance + 1e-8)
        }
    }
  }
  assert.equal(previewNear(0, 62, 1), 0.015)
})
