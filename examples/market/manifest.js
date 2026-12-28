import { plan } from './plan.js'

export function marketManifest(scene, rally, video) {
  const preview = './preview/' + scene.revision + '/'
  const { front, rear, start } = plan(scene.kit)
  return {
    protocol: 'doorway/2',
    name: [...scene.name].reduce((s, char) => ((s + char).length <= 40 ? s + char : s), '').trim(),
    runtime: './play/',
    color: '#c7ff9c',
    requires: ['webgl2'],
    preview: { poster: preview + 'poster.png', ...(video ? { video: preview + 'tour.mp4' } : {}) },
    start,
    entrance: 'station',
    doors: [
      { id: 'station', name: 'Station', ...rear, yaw: Math.PI },
      {
        id: 'rally',
        name: rally ? 'Neon Rally' : 'Exit',
        ...front,
        ...(rally ? { href: rally + '/#start' } : {}),
      },
    ],
  }
}
