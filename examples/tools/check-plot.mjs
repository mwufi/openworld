import { openSync, readSync, closeSync } from 'node:fs'
import { checkPlot, unrealRows } from '../../sdk/plot.js'

// Keep the command safe to run on a draft from someone else.
function json(path) {
  const fd = openSync(path, 'r')
  try {
    const buf = Buffer.alloc(256 * 1024 + 1)
    let total = 0
    while (total < buf.length) {
      const count = readSync(fd, buf, total, buf.length - total)
      if (!count) break
      total += count
    }
    if (total === buf.length) throw Error('Keep each file within 256 KiB.')
    return JSON.parse(buf.toString('utf8', 0, total))
  } finally {
    closeSync(fd)
  }
}

try {
  const [rules, draft, option, ...more] = process.argv.slice(2)
  if (!rules || !draft || (option && option !== '--unreal') || more.length)
    throw Error('Use node examples/tools/check-plot.mjs kit.json layout.json [--unreal]')
  const result = checkPlot(json(rules), json(draft))
  if (!result.ok) {
    process.exitCode = 1
    console.error(JSON.stringify(result))
  } else console.log(JSON.stringify(option ? unrealRows(result.placements) : result, null, 2))
} catch (error) {
  console.error(JSON.stringify({ ok: false, error: { code: 'input', message: error.message } }))
  process.exitCode = 2
}
