// Capture your own trusted build on a developer machine or isolated CI worker.
// The shared Workshop service never loads a submitted game or URL.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual, parseArgs, promisify } from 'node:util'
import { local, withLocalViewer } from './local-viewer.mjs'
import { discover, parseManifest } from '../browser/manifest.js'
import { entrance, wrap } from '../sdk/geometry.js'

const execute = promisify(execFile)
const fps = 18
const count = 4 * fps
async function connect(info) {
  const { deviceCheck, Unsupported } = await import('/browser/device.js')
  const { Peer } = await import('/browser/peer.js')
  const missing = await deviceCheck()(info.requires)
  if (missing.length) throw new Unsupported(info, missing)
  let failure, waiting
  const peer = new Peer(info, {
    stage: document.body,
    changed() {},
    failed(_, reason) {
      failure = new Error(reason)
      waiting?.reject(failure)
    },
    present(_, actual) {
      // A busy engine can still be presenting frames from the previous pose.
      if (!waiting || Object.keys(waiting.pose).some((k) => Math.abs(actual[k] - waiting.pose[k]) > 0.0001))
        return
      waiting.resolve()
      waiting = null
    },
  })
  await peer.ready
  peer.show(true)
  window.look = async (pose) => {
    if (failure) throw failure
    let timer
    try {
      await new Promise((resolve, reject) => {
        waiting = { pose, resolve, reject }
        timer = setTimeout(() => reject(Error('The game did not return the requested preview pose.')), 10000)
        peer.preview(pose, null, false)
      })
      await new Promise(requestAnimationFrame)
    } finally {
      clearTimeout(timer)
    }
  }
  return peer.engine
}

async function render(info, pose, temp, options) {
  return withLocalViewer(info, options, async (page) => {
    const engine = await page.evaluate(connect, info)
    for (let i = 0; i < count; i++) {
      const angle = (i * 2 * Math.PI) / count
      await page.evaluate((p) => window.look(p), {
        ...pose,
        yaw: wrap(pose.yaw + 0.24 * Math.sin(angle)),
        fov: pose.fov - 2 * (1 - Math.cos(angle)),
      })
      await page.screenshot({
        path: join(temp, String(i).padStart(3, '0') + '.jpg'),
        type: 'jpeg',
        scale: 'css',
        quality: 93,
        timeout: 10000,
      })
    }
    return engine
  })
}

export async function recordPreview(value, directory, options = {}) {
  const game = local(value)
  const dest = resolve(directory)
  const name = basename(dest)
  if (!/^[\w-]{1,60}$/.test(name)) throw Error('Use a folder name such as clip.')
  if (existsSync(dest)) throw Error('Choose a new folder for the recording.')
  const info = await discover(game.href, AbortSignal.timeout(15000))
  const entry = game.hash && info.doors.find((d) => d.id === game.hash.slice(1))
  if (game.hash && !entry) throw Error('No such entrance ' + game.hash + '.')
  const pose = entry ? entrance(entry, info.start.fov) : info.start
  const preview = { poster: './' + name + '/cover.jpg', video: './' + name + '/tour.mp4' }
  const path = join(dirname(dest), '.well-known', 'door.json')
  let source, manifest
  if (options.attach) {
    if (!new URL(info.canonical).pathname.endsWith('/'))
      throw Error('Use the game directory URL with --attach.')
    source = await readFile(path, 'utf8')
    manifest = JSON.parse(source)
    if (!isDeepStrictEqual(info, parseManifest(manifest, game.href)))
      throw Error('The local manifest differs from the running game.')
    manifest.preview = preview
    parseManifest(manifest, game.href)
  }
  const temp = await mkdtemp(join(tmpdir(), 'door-preview-'))
  try {
    const engine = await render(info, pose, temp, options)
    await execute(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-nostdin',
        '-framerate',
        String(fps),
        '-i',
        '%03d.jpg',
        '-an',
        '-vcodec',
        'libx264',
        '-threads',
        '2',
        '-pix_fmt',
        'yuv420p',
        '-preset',
        'medium',
        '-crf',
        '23',
        '-movflags',
        '+faststart',
        'tour.mp4',
      ],
      { cwd: temp, timeout: 60000 },
    )
    if (
      (await stat(join(temp, 'tour.mp4'))).size > 8 * 1024 * 1024 ||
      (await stat(join(temp, '000.jpg'))).size > 2 * 1024 * 1024
    )
      throw Error('This recording is too large for a Door preview.')
    await mkdir(dest)
    await copyFile(join(temp, '000.jpg'), join(dest, 'cover.jpg'))
    await copyFile(join(temp, 'tour.mp4'), join(dest, 'tour.mp4'))
    await writeFile(join(dest, 'preview.json'), JSON.stringify({ preview }, null, 2) + '\n', { flag: 'wx' })
    if (manifest) {
      if ((await readFile(path, 'utf8')) !== source)
        throw Error('The manifest changed during recording. The clip is ready. Add preview.json by hand.')
      const staged = join(dest, 'new-manifest.json')
      await writeFile(staged, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' })
      await rename(staged, path)
    }
    return { engine, preview }
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        software: { type: 'boolean' },
        attach: { type: 'boolean' },
        assets: { type: 'string', multiple: true },
      },
    })
    if (positionals.length !== 2)
      throw Error(
        'Run npm run record:preview -- http://localhost:8086/ ../pier/clip [--attach] [--software] [--assets http://localhost:8087]',
      )
    const { engine, preview } = await recordPreview(...positionals, values)
    console.log(engine + ' · 4 seconds · 960 × 600 · silent MP4 and JPEG')
    console.log(
      values.attach
        ? 'Updated .well-known/door.json. Run npm run check:world -- ' + positionals[0]
        : 'Keep this folder in the game root and merge preview.json into .well-known/door.json.',
    )
    console.log(JSON.stringify({ preview }, null, 2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
