// Record a deterministic run through the two actual WebGL canvases.
// Advance the page clock one frame at a time so slower test GPUs can keep up.
import { chromium } from 'playwright-core'
import { hosts } from './hosts.mjs'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { strict as assert } from 'node:assert'

const fps = 20
const app = await hosts({ sameSite: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 960, height: 600 } })
const output = process.env.OUTPUT || 'previews/walk.mp4'
mkdirSync(dirname(output), { recursive: true })
const ffmpeg = spawn(
  'ffmpeg',
  [
    '-loglevel',
    'error',
    '-f',
    'image2pipe',
    '-framerate',
    String(fps),
    '-i',
    'pipe:0',
    '-vcodec',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-crf',
    '20',
    '-preset',
    'veryfast',
    '-y',
    output,
  ],
  { stdio: ['pipe', 'ignore', 'inherit'] },
)
const end = once(ffmpeg, 'close')
try {
  page.on('pageerror', console.error)
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text())
  })
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.goto(app.start)
  await page.waitForFunction(() => window.doorway?.diagnostics.status === 'live', null, { timeout: 60000 })
  // Allow both busy WebGL frames to reach the pause before its deadline.
  // Keep the jump smaller than the live peer's 16 second heartbeat timeout.
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 8000))
  const codes = ['w', 'Space', 'Shift', 'ArrowRight']
  const active = new Set()
  for (let i = 0; i < 286; i++) {
    const desired = new Set()
    if (i === 13 || i === 145) await page.keyboard.press('e')
    if ([24, 60, 140, 181].includes(i)) await page.keyboard.press('v')
    if (i === 29) await page.locator('#signature').focus()
    if (i >= 30 && i < 46 && i % 2 === 0) await page.keyboard.type('Wanderer'[(i - 30) / 2])
    if (i === 47) await page.keyboard.press('Enter')
    if ((i >= 64 && i < 138) || (i >= 233 && i < 273)) desired.add('w')
    if (i >= 181 && i < 191) desired.add('Space')
    if (i >= 195 && i < 227) desired.add('ArrowRight')
    if (i >= 232 && i < 244) desired.add('Shift')
    for (const key of codes) {
      if (desired.has(key) && !active.has(key)) {
        active.add(key)
        await page.keyboard.down(key)
      } else if (!desired.has(key) && active.has(key)) {
        await page.keyboard.up(key)
        active.delete(key)
      }
    }
    await page.clock.fastForward(1000 / fps)
    const buf = await page.screenshot({ type: 'jpeg', quality: 95, timeout: 8000 })
    if (!ffmpeg.stdin.write(buf)) await once(ffmpeg.stdin, 'drain')
    if (i % 10 === 0) {
      const p = await page.evaluate(() => window.doorway.pose)
      console.log(i, p.x.toFixed(2), p.y.toFixed(2), p.z.toFixed(2), p.yaw.toFixed(2), p.inside, p.hasStar)
    }
  }
  const final = await page.evaluate(() => window.doorway.pose)
  assert.ok(final.hasStar && !final.inside)
} finally {
  ffmpeg.stdin.end()
  await browser.close()
  await app.close()
}
assert.equal((await end)[0], 0)
