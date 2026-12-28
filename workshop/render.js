import { createCanvas, ImageData } from '@napi-rs/canvas'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { once } from 'node:events'
import { checkPlot } from '../sdk/plot.js'
import { drawDistrict, along } from '../examples/market/draw.js'
import { fail } from './validation.js'

// No browser or author code runs on the host. The only input to ffmpeg
// is a fixed-size stream of pixels from this renderer.
const frames = 72,
  fps = 18,
  width = 900,
  height = 606
export function texture({ width, height, rgba }) {
  const image = createCanvas(width, height)
  const bytes = new Uint8ClampedArray(Buffer.from(rgba, 'base64'))
  image.getContext('2d').putImageData(new ImageData(bytes, width, height), 0, 0)
  return image
}

function painter(scene) {
  const { kit, layout, assets } = scene
  const check = checkPlot(kit, layout)
  if (!check.ok) fail(422, 'scene', 'This district can’t be drawn.')
  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d')
  const sign = assets.sign && texture(assets.sign)
  return (frame) => {
    const progress = frame / (frames - 1)
    const walker = along(check.route, progress * progress * (3 - 2 * progress))
    drawDistrict(ctx, kit, layout.items, check, { time: frame / fps, walker, sign, background: true })
    return canvas
  }
}

export function canFilm(scene) {
  return scene.kit.rows * scene.kit.columns <= 256
}
export async function render(scene, file) {
  if (file.startsWith('assets/')) {
    const slot = file.slice(7, -4)
    if (!Object.hasOwn(scene.assets, slot)) fail(404, 'asset', 'This version has no image in that slot.')
    return texture(scene.assets[slot]).encode('png')
  }
  const draw = painter(scene)
  if (file === 'poster.png') return draw(0).encode('png')
  if (file !== 'tour.mp4' || !canFilm(scene)) fail(404, 'video', 'Use the poster for this district.')
  const dir = await mkdtemp(join(tmpdir(), 'door-preview-'))
  const output = join(dir, 'tour.mp4')
  const child = spawn(
    'ffmpeg',
    [
      '-v',
      'error',
      '-nostdin',
      '-protocol_whitelist',
      'pipe',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      width + 'x' + height,
      '-r',
      String(fps),
      '-i',
      'pipe:0',
      '-an',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-preset',
      'veryfast',
      '-threads',
      '2',
      '-crf',
      '20',
      '-maxrate',
      '2000k',
      '-bufsize',
      '4000k',
      '-movflags',
      '+faststart',
      output,
    ],
    {
      stdio: ['pipe', 'ignore', 'ignore'],
      timeout: 20000,
      killSignal: 'SIGKILL',
      env: { PATH: process.env.PATH },
    },
  )
  try {
    async function* pixels() {
      for (let f = 0; f < frames; f++) {
        yield Buffer.from(draw(f).data())
        await new Promise((resolve) => setImmediate(resolve))
      }
    }
    const [[code]] = await Promise.all([once(child, 'close'), pipeline(pixels(), child.stdin)])
    if (code !== 0) throw Error('Video encoding failed.')
    return await readFile(output)
  } catch {
    child.kill('SIGKILL')
    fail(503, 'video', 'The video is unavailable. The district and poster still work.')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
