import { checkPlot } from '../../sdk/plot.js'
import { short } from '../../sdk/links.js'

export class Problem extends Error {
  constructor(status, code, message, path) {
    super(message)
    Object.assign(this, { status, code, path })
  }
}
export function fail(status, code, message, path) {
  throw new Problem(status, code, message, path)
}
export const object = (value) => !!value && typeof value === 'object' && !Array.isArray(value)
export function only(value, fields, path = 'body') {
  if (!object(value) || Object.keys(value).some((key) => !fields.includes(key))) {
    fail(400, 'fields', 'Use only these fields in ' + path + ' — ' + fields.join(', ') + '.', path)
  }
}
export function label(input, field, max) {
  try {
    return short(input, max)
  } catch {
    fail(400, 'label', 'Use plain text between 1 and ' + max + ' characters.', field)
  }
}
export function validBase(base, revision) {
  if (base !== revision)
    fail(409, 'stale', 'The district changed. Load revision ' + revision + ' before making changes.', 'base')
}
export function validateScene(kit, layout) {
  only(
    kit,
    [
      'format',
      'plot',
      'kit',
      'revision',
      'columns',
      'rows',
      'meters',
      'entry',
      'exit',
      'reserved',
      'budget',
      'pieces',
      'textures',
    ],
    'kit',
  )
  const result = checkPlot(kit, layout)
  if (!result.ok) {
    const { code, message, path } = result.error
    fail(code === 'stale' ? 409 : 422, code, message, path)
  }
  if (kit.revision > 2_000_000_000) fail(422, 'revision', 'Choose a smaller starting revision.')
  for (const p of kit.pieces) only(p, ['id', 'width', 'depth', 'cost'], 'kit.pieces')
  if (Buffer.byteLength(JSON.stringify({ kit, layout })) > 196608)
    fail(413, 'scene', 'Keep the kit and layout under 192 KiB.')
  return result
}

// Store the source pixels so a project remains portable across object stores.
// The server never decodes participant-supplied containers, URLs or scripts.
export function textures(kit, previous, edits) {
  only(edits, kit.textures ?? [], 'assets')
  const output = { ...previous }
  for (const [key, image] of Object.entries(edits)) {
    if (image === null) {
      delete output[key]
      continue
    }
    const path = 'assets.' + key
    only(image, ['width', 'height', 'rgba'], path)
    const { width, height, rgba } = image
    if (
      ![width, height].every((n) => Number.isInteger(n) && n >= 1 && n <= 128) ||
      typeof rgba !== 'string' ||
      rgba.length !== 4 * Math.ceil((width * height * 4) / 3) ||
      Buffer.from(rgba, 'base64').length !== width * height * 4 ||
      Buffer.from(rgba, 'base64').toString('base64') !== rgba
    )
      fail(422, 'texture', 'Use base64 RGBA pixels up to 128 × 128 per texture.', path)
    output[key] = { width, height, rgba }
  }
  if (Buffer.byteLength(JSON.stringify(output)) > 131072)
    fail(413, 'textures', 'Keep combined texture data under 128 KiB.')
  return output
}
