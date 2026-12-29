import * as T from 'three'
import { visibility } from './visibility.js'

// Extract creases from each original shape once. The many instances of a
// leaf or stone all reuse the result, then go into one line draw call.
function ink(groups, filters) {
  const ends = []
  const shapes = new Map()
  const vertices = [],
    colors = []
  const v = new T.Vector3()
  function point(p, c) {
    vertices.push(p.x, p.y, p.z)
    colors.push(c.r, c.g, c.b)
  }
  const stone = new T.Color(0x79ddff),
    trim = new T.Color(0xb0f6ff)
  const leaf = new T.Color(0x207fbd)
  const horizon = new T.Color(0x3679b9),
    pavement = new T.Color(0x307cb7)
  for (const group of groups) {
    for (const mesh of group.children) {
      const { geometry, matrixWorld, position, scale } = mesh
      const distant = Math.hypot(position.x, position.z) > 40
      const organic = [
        'DodecahedronGeometry',
        'IcosahedronGeometry',
        'ConeGeometry',
        'OctahedronGeometry',
      ].includes(geometry.type)
      // Skip clouds, waves, stems and tiny petals. Their outlines would
      // close up into solid areas of ink at this scale.
      if ((distant && position.y > 5) || (scale.y < 0.03 && position.y < 0) || scale.x < 0.02) continue
      if (organic && Math.max(scale.x, scale.y, scale.z) < 0.2) continue
      let c = stone
      if (distant) c = horizon
      else if (organic) c = leaf
      else if (position.y < 0.01) c = pavement
      else if (Math.abs(position.x) < 2.7 && position.z < 1) c = trim
      if (!shapes.has(geometry)) {
        const threshold = geometry.type === 'SphereGeometry' ? 10 : 26
        shapes.set(geometry, new T.EdgesGeometry(geometry, threshold).attributes.position)
      }
      const edges = shapes.get(geometry)
      for (let i = 0; i < edges.count; i++) {
        point(v.fromBufferAttribute(edges, i).applyMatrix4(matrixWorld), c)
      }
      ends.push(vertices.length / 3)
    }
  }

  // A protractor outside the portal and metre marks on both sides of the path.
  for (let i = 0; i <= 90; i++) {
    const a = (i * Math.PI) / 90
    const mark = (r, angle = a) => v.set(r * Math.cos(angle), 3.1 + r * Math.sin(angle), 0.55)
    const major = i % 5 === 0
    point(mark(2.76), major ? trim : leaf)
    point(mark(major ? 2.96 : 2.84), major ? trim : leaf)
    if (i < 90) {
      point(mark(2.74), stone)
      point(mark(2.74, a + Math.PI / 90), stone)
    }
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 130; i++) {
      const major = i % 10 === 0
      point(v.set(s * 2.18, 0.033, i / 10), major ? trim : stone)
      point(v.set(s * (major ? 1.94 : 2.1), 0.033, i / 10), major ? trim : stone)
    }
  }
  const lines = new T.BufferGeometry()
  lines.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  lines.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  if (filters) {
    ends.push(vertices.length / 3)
    filters.push(visibility(lines, ends))
  }
  return new T.LineSegments(lines, new T.LineBasicMaterial({ vertexColors: true }))
}

// Both grids are projected in world space. Fade out subdivisions as their
// separation approaches a single pixel to keep the horizon from shimmering.
const grid = `
  float grid(vec2 p) {
    vec2 footprint = max(fwidth(p), vec2(0.0001));
    vec2 d = abs(fract(p-0.5)-0.5) / footprint;
    vec2 alpha = (1.0 - smoothstep(vec2(0.0), vec2(1.05), d))
      * (1.0 - smoothstep(vec2(0.12), vec2(0.6), footprint));
    return max(alpha.x,alpha.y);
  }`

// The two shaders use display-space ink colours for the default canvas.
function draftingSky(geometry) {
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 dir;
      void main() {
        dir = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
      }`,
    fragmentShader: `
      ${grid}
      varying vec3 dir;
      void main() {
        vec3 v = normalize(dir);
        vec2 angles = vec2(atan(v.x,-v.z), asin(clamp(v.y,-1.0,1.0))) * 5.72958;
        vec3 c = mix(vec3(0.07,0.25,0.51), vec3(0.014,0.032,0.144), smoothstep(-0.18,0.74,v.y));
        c += vec3(0.06,0.28,0.42) * (0.27 * grid(angles * 4.0) + 0.55 * grid(angles));
        gl_FragColor = vec4(c,1.0);
      }`,
  })
  return new T.Mesh(geometry, material)
}

function draftingSurface() {
  return new T.ShaderMaterial({
    clipping: true,
    vertexColors: true,
    // Keep coincident edges above the surface without drawing through walls.
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    vertexShader: `
      #include <clipping_planes_pars_vertex>
      varying vec3 p, n, tint;
      void main() {
        p = (modelMatrix * vec4(position,1.0)).xyz;
        n = mat3(modelMatrix) * normal;
        tint = color;
        vec4 mvPosition = viewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: `
      ${grid}
      #include <clipping_planes_pars_fragment>
      varying vec3 p, n, tint;
      void main() {
        #include <clipping_planes_fragment>
        vec3 normal = normalize(n);
        float light = 0.5 + 0.5 * dot(normal,vec3(0.45,0.8,0.38));
        vec3 c = vec3(0.016,0.034,0.13) + vec3(0.018,0.098,0.18)*light;
        c += tint.r * vec3(0.02,0.045,0.048);
        c += smoothstep(0.68,0.94,tint.r-tint.g) * vec3(0.1,0.49,0.62) * light;
        float fog = smoothstep(10.0,75.0,length(p-cameraPosition));
        float floorMask = step(0.96,normal.y) * step(p.y,0.1);
        c += vec3(0.06,0.46,0.62) * floorMask * (grid(p.xz)*0.64 + grid(p.xz*4.0)*0.26);
        float rim = abs(length(vec2(p.x,max(p.y-3.1,0.0)))-1.8);
        float glow = exp(-8.0*rim) * max(0.0,1.0-abs(p.z-0.55));
        c += vec3(0.09,0.68,0.81) * glow;
        if (p.y > 5.0 && length(p.xz) > 40.0) discard;
        gl_FragColor = vec4(mix(c,vec3(0.056,0.18,0.38),fog),1.0);
      }`,
  })
}

// Reuse the coast's geometry and camera. Only the Three.js canvas changes.
export function blueprintScene({ sky, sea, landscape, background, rim, staticSet, far, filters }) {
  const plan = new T.Scene()
  plan.fog = new T.FogExp2(0x123267, 0.022)
  const solid = draftingSurface()
  const ocean = sea.clone()
  ocean.material = solid
  plan.add(
    draftingSky(sky.geometry),
    ocean,
    new T.Mesh(landscape.geometry, solid),
    new T.Mesh(background.geometry, solid),
    new T.Mesh(rim.geometry, new T.MeshBasicMaterial({ color: 0xddffff })),
    ink([staticSet, far], filters),
  )
  return plan
}
