import type { Mesh, ShapeGeometry, ShaderMaterial } from 'three'

/** Start hidden. Show only while door.hasView(id) is true. */
export function archCutout(): Mesh<ShapeGeometry, ShaderMaterial>
