export function marketManifest(scene, rally, video) {
  const preview = './preview/' + scene.revision + '/'
  return {
    protocol: 'doorway/2',
    name: [...scene.name].reduce((s, char) => ((s + char).length <= 40 ? s + char : s), '').trim(),
    runtime: './play/',
    color: '#c7ff9c',
    requires: ['webgl2'],
    preview: { poster: preview + 'poster.png', ...(video ? { video: preview + 'tour.mp4' } : {}) },
    start: { x: 6, z: 10.6 },
    entrance: 'station',
    doors: [
      { id: 'station', name: 'Station', x: 6, z: 12, yaw: Math.PI },
      {
        id: 'rally',
        name: rally ? 'Neon Rally' : 'Exit',
        x: 6,
        z: -2,
        ...(rally ? { href: rally + '/#start' } : {}),
      },
    ],
  }
}
