import { preview } from 'vite'

// Serve the same two directories a user could upload to separate sites.
export async function hosts({ sameSite = false } = {}) {
  const site = (outDir) =>
    preview({ configFile: false, publicDir: false, build: { outDir }, preview: { host: '127.0.0.1', port: 0 } })
  const coast = await site('dist/coast')
  const garden = await site('dist/garden')
  const url = (s) => 'http://127.0.0.1:' + s.httpServer.address().port + '/'
  const dest = sameSite ? url(garden) : url(garden).replace('127.0.0.1', 'localhost')
  return {
    home: url(coast),
    dest,
    start: url(coast) + '?door=' + encodeURIComponent(dest),
    close: async () => Promise.all([coast.close(), garden.close()]),
  }
}
