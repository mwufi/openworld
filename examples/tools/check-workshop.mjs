// Check a provider from public HTTP responses alone. No npm install, game
// runtime, write access, S3 credentials or Workshop implementation needed.
import { readFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { pathToFileURL } from 'node:url'
import { projectURL, validateDistrict, workshopProtocol } from '../../sdk/workshop.js'

export async function checkWorkshop(value, { rules, request = fetch, media = false } = {}) {
  const { url, id } = projectURL(value)
  const origin = url.origin
  const path = '/v1/projects/' + id
  async function read(suffix, type = 'application/json') {
    const json = type === 'application/json'
    const response = await request(origin + suffix, {
      method: json ? 'GET' : 'HEAD',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(20000),
      headers: { Origin: 'https://game.example' },
    })
    if (
      response.status !== 200 ||
      response.headers.get('access-control-allow-origin') !== '*' ||
      response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== type
    ) {
      await response.body?.cancel()
      throw Error('Expect HTTP 200, anonymous CORS (*) and ' + type + ' at ' + suffix)
    }
    if (!json) {
      const bytes = Number(response.headers.get('content-length'))
      if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes > (type === 'video/mp4' ? 8 : 2) * 1024 * 1024)
        throw Error('Check the media size and Content-Length at ' + suffix)
      return
    }
    const chunks = []
    let size = 0
    for await (const chunk of response.body) {
      if ((size += chunk.length) > 256 * 1024) throw Error('Response exceeds 256 KiB at ' + suffix)
      chunks.push(chunk)
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString())
    } catch {
      throw Error('Invalid JSON at ' + suffix)
    }
  }
  const descriptor = await read('/.well-known/door-workshop.json')
  if (
    descriptor.protocol !== workshopProtocol ||
    descriptor.origin !== origin ||
    descriptor.projects !== '/v1/projects' ||
    !descriptor.formats?.includes('door-plot/draft-1')
  ) {
    throw Error('Check the service protocol, origin, project path and plot format.')
  }
  const scene = await read(url.pathname)
  if (scene.kit?.revision !== scene.revision) throw Error('The kit revision does not match the release.')
  const data = validateDistrict(rules === undefined ? scene.kit : rules, scene, value)
  const pinned = path + '/revisions/' + data.revision
  const copy = await read(pinned)
  if (!isDeepStrictEqual(copy, scene)) throw Error('The pinned release differs from the district just read.')
  if (!isDeepStrictEqual(await read(pinned + '/layout.json'), data.layout))
    throw Error('The layout export differs from the district.')
  const files = []
  for (const name of Object.keys(data.assets)) {
    files.push([pinned + '/assets/' + name + '.png', 'image/png'])
  }
  for (const [name, file, type] of [
    ['poster', 'poster.png', 'image/png'],
    ['video', 'tour.mp4', 'video/mp4'],
  ]) {
    if (!scene.preview?.[name]) continue
    if (scene.preview[name] !== pinned + '/' + file) throw Error('Expected a preview pinned to this release.')
    files.push([pinned + '/' + file, type])
  }
  if (media) for (const [file, type] of files) await read(file, type)
  return {
    protocol: workshopProtocol,
    pinned: origin + pinned,
    pieces: data.placements.length,
    cost: data.cost,
    routeCells: data.route.length,
    checkedAgainst: rules ? 'local kit' : 'provider sample',
    mediaChecked: media ? files.length : 0,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2)
    const [url, path, extra] = args.filter((arg) => arg !== '--media')
    if (!url || extra) throw Error('Use node examples/tools/check-workshop.mjs PROJECT_URL [kit.json] [--media].')
    const rules = path ? JSON.parse(await readFile(path, 'utf8')) : undefined
    console.log(JSON.stringify(await checkWorkshop(url, { rules, media: args.includes('--media') }), null, 2))
  } catch (error) {
    console.error(JSON.stringify({ ok: false, error: error.message }))
    process.exitCode = 1
  }
}
