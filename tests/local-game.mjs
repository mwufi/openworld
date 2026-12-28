import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createWorld, starterManifest } from '../tools/create-world.mjs'

export async function project(t, extra = {}) {
  const root = await mkdtemp(join(tmpdir(), 'door-local-game-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const game = join(root, 'game')
  const viewer = 'http://localhost:8080'
  const manifest = { ...starterManifest('https://rally.example/'), ...extra }
  createWorld(game, manifest, viewer)
  const { server } = await import(pathToFileURL(join(game, 'serve.mjs')))
  const site = server().listen(0, '127.0.0.1')
  t.after(() => site.close())
  await once(site, 'listening')
  const url = 'http://localhost:' + site.address().port + '/'
  const output = join(game, 'clip')
  const path = join(game, '.well-known', 'door.json')
  return { game, viewer, manifest, url, output, path, site }
}
