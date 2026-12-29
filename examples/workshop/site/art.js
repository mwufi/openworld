import { el, icon, button, fileButton, modal, p, close } from './ui.js'

export function image(data) {
  if (!data) return null
  const { width, height, rgba } = data
  if (
    ![width, height].every((i) => Number.isInteger(i) && i > 0 && i <= 128) ||
    typeof rgba !== 'string' ||
    rgba.length > 87384
  )
    throw Error('Use a texture up to 128 × 128.')
  const pixels = Uint8ClampedArray.from(atob(rgba), (s) => s.charCodeAt(0))
  if (pixels.length !== width * height * 4) throw Error('Missing pixels in a texture.')
  const canvas = el('canvas', 'texture')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0)
  return canvas
}
export function validateArt(kit, assets) {
  if (!assets || typeof assets !== 'object' || Array.isArray(assets))
    throw Error('Expected an object of textures.')
  for (const [name, data] of Object.entries(assets)) {
    if (!kit.textures?.includes(name) || !data) throw Error('Unexpected texture in this kit.')
    image(data)
  }
}
function pixels(canvas) {
  const { width, height } = canvas
  const rgba = canvas.getContext('2d').getImageData(0, 0, width, height).data
  let str = ''
  for (let i = 0; i < rgba.length; i += 8192) str += String.fromCharCode(...rgba.subarray(i, i + 8192))
  return { width, height, rgba: btoa(str) }
}

const colors = ['#29213d', '#ffffff', '#c7ff92', '#85e9e9', '#8b84ff', '#ff82b7', '#ff6c55', '#ffd97a']
const cat = [
  '................',
  '................',
  '...5........5...',
  '...55......55...',
  '...5155555515...',
  '...5115555115...',
  '..555555555555..',
  '..555555555555..',
  '..551155551155..',
  '..550055550055..',
  '..555557755555..',
  '..555515515555..',
  '...5555115555...',
  '.....555555.....',
  '................',
  '................',
]
export function paint(slot, current, save) {
  const canvas = el('canvas', 'pixel')
  canvas.setAttribute('aria-label', 'Paint a square texture or choose an image')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  function blank(w = 16, h = w) {
    canvas.width = w
    canvas.height = h
    ctx.fillStyle = colors[0]
    ctx.fillRect(0, 0, w, h)
  }
  let selected = 2
  if (current) {
    blank(current.width, current.height)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image(current), 0, 0)
  } else {
    blank()
    cat.forEach((row, y) =>
      [...row].forEach((value, x) => {
        if (value !== '.') {
          ctx.fillStyle = colors[Number(value)]
          ctx.fillRect(x, y, 1, 1)
        }
      }),
    )
  }
  const swatches = el('div', 'swatches')
  for (const [i, color] of colors.entries()) {
    const b = button('', null, () => {
      selected = i
      for (const cell of swatches.children) cell.setAttribute('aria-pressed', String(cell === b))
    })
    b.setAttribute('aria-pressed', String(i === selected))
    b.setAttribute('aria-label', ['Ink', 'White', 'Lime', 'Sky', 'Violet', 'Pink', 'Coral', 'Gold'][i])
    b.style.backgroundColor = color
    swatches.append(b)
  }
  function dab(e) {
    const r = canvas.getBoundingClientRect()
    const x = Math.floor(((e.clientX - r.left) / r.width) * canvas.width)
    const y = Math.floor(((e.clientY - r.top) / r.height) * canvas.height)
    ctx.fillStyle = colors[selected]
    ctx.fillRect(x, y, 1, 1)
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    dab(e)
  }
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) dab(e)
  }
  const upload = fileButton(
    'Use an image',
    async (f) => {
      if (!['image/png', 'image/webp', 'image/jpeg'].includes(f.type))
        throw Error('Use a PNG, JPEG or WebP image.')
      const bitmap = await createImageBitmap(f)
      const span = Math.min(bitmap.width, bitmap.height)
      try {
        blank(Math.min(span, 128))
        ctx.drawImage(
          bitmap,
          (bitmap.width - span) / 2,
          (bitmap.height - span) / 2,
          span,
          span,
          0,
          0,
          canvas.width,
          canvas.height,
        )
      } finally {
        bitmap.close()
      }
    },
    'image/png,image/jpeg,image/webp',
  )
  const controls = el(
    'div',
    'actions',
    upload,
    button('Clear', null, () => blank()),
  )
  if (current)
    controls.append(
      button(
        'Remove',
        null,
        () => {
          save(null)
          close()
        },
        'danger',
      ),
    )
  modal(
    'District ' + slot,
    p('Draw on the grid or crop a photo to a square. Only the pixels are shared.'),
    canvas,
    swatches,
    controls,
    button(
      'Use this artwork',
      'check',
      () => {
        save(pixels(canvas))
        close()
      },
      'primary',
    ),
  )
}
export function assetRow(slot, data, save) {
  const b = save ? button('', null, () => paint(slot, data, save), 'asset') : el('div', 'asset')
  b.append(
    data ? image(data) : el('span', 'img-icon', icon('picture')),
    el(
      'div',
      '',
      el('strong', '', slot === 'sign' ? 'District sign' : slot),
      el(
        'small',
        '',
        data ? data.width + ' × ' + data.height + ' pixels' : save ? 'Draw or upload artwork' : 'No artwork',
      ),
    ),
  )
  if (save) b.append(icon('next'))
  return b
}
