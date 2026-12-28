import * as T from 'three'

// Painted locally with Canvas 2D so the demo never needs a font or image host.
export function canvasMap(w, h, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d'), w, h)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}
export function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
function skyline(c, w, h) {
  const roll = random(1256)
  const sky = c.createLinearGradient(0, 0, 0, h)
  for (const [p, color] of [
    [0, '#130e38'],
    [0.25, '#5e3cb1'],
    [0.46, '#f175a6'],
    [0.58, '#ef93ac'],
    [0.75, '#5c346d'],
    [1, '#201c49'],
  ])
    sky.addColorStop(p, color)
  c.fillStyle = sky
  c.fillRect(0, 0, w, h)
  for (let i = 0; i < 950; i++) {
    const x = roll() * w,
      y = roll() * h * 0.58,
      r = roll()
    c.fillStyle = r > 0.96 ? '#fff6c9' : '#fff9ff99'
    c.fillRect(x, y, r * 2 + 1, r * 2 + 1)
    if (r > 0.96) {
      c.fillRect(x - 4, y + 0.5, 11, 2)
      c.fillRect(x + 0.5, y - 4, 2, 11)
    }
  }
  const x = w * 0.651,
    y = h * 0.34
  const halo = c.createRadialGradient(x, y, 69, x, y, 330)
  halo.addColorStop(0, '#fff6a676')
  halo.addColorStop(1, '#fff68a00')
  c.fillStyle = halo
  c.fillRect(x - 340, y - 340, 680, 680)
  c.fillStyle = '#fff3b0'
  c.beginPath()
  c.arc(x, y, 82, 0, Math.PI * 2)
  c.fill()
  c.strokeStyle = '#ffc8958f'
  c.lineWidth = 3
  c.beginPath()
  c.arc(x, y, 92, 0, Math.PI * 2)
  c.stroke()
  c.fillStyle = '#ef9aad'
  for (let i = 0; i < 4; i++) c.fillRect(x - 100 + i * 7, y + 25 + i * 14, 180 - i * 15, 3 + i)
  for (let i = 0; i < 46; i++) {
    c.fillStyle = i % 2 ? '#ffa6b53f' : '#fa98bd61'
    c.fillRect(roll() * w, 260 + roll() * 150, 15 + roll() * 185, 1 + roll() * 6)
  }
  for (let layer = 0; layer < 4; layer++) {
    const color = ['#b45898', '#814b99', '#503575', '#29254f'][layer]
    for (let x = -36; x < w; ) {
      const size = 15 + Math.round(roll() * 38) + layer * 5
      const y =
        Math.floor(405 + layer * 56 + roll() * 180 - 90 * Math.cos(x / 110)) - (roll() > 0.9 ? 100 : 0)
      c.fillStyle = color
      c.fillRect(x, y, size, h - y)
      c.fillRect(x + 5, y - 15, size * 0.48, 25)
      c.fillRect(x + 6, y - 32, 2, 43)
      c.fillStyle = '#ffd6ad'
      c.fillRect(x + 6, y - 32, 2, 3)
      c.fillStyle = ['#ed85b2', '#feb9d6', '#aa85eb', '#fe69ac'][layer]
      c.fillRect(x, y, 2, h - y)
      for (let a = x + 5; a < x + size - 4; a += 7) {
        const color = ['#ffc284', '#e9a7ff', '#70eaff', '#ff85cf'][Math.floor(roll() * 4)]
        for (let b = y + 7; b < h && b < 790; b += 11) {
          c.fillStyle = roll() > 0.67 ? color : '#271f561e'
          c.fillRect(a, b, 4, 6)
        }
      }
      x += size + roll() * 7
    }
  }
}
export function surround(scene) {
  const map = canvasMap(2048, 1024, skyline)
  const material = new T.MeshBasicMaterial({ map, fog: false })
  const panel = new T.PlaneGeometry(88, 44)
  for (let i = 0; i < 4; i++) {
    const mesh = new T.Mesh(panel, material)
    const a = (i * Math.PI) / 2
    mesh.rotation.y = a
    mesh.position.set(6 - 44 * Math.sin(a), 8, 5 - 44 * Math.cos(a))
    scene.add(mesh)
  }
}

function title(c, text, x, y, size, fill) {
  c.font = '900 ' + size + 'px sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = fill
  c.fillText(text, x, y)
}

export function signTexture(name, color, icon) {
  const arc = (c, x, y, r, from = 0, to = 2 * Math.PI) => {
    c.beginPath()
    c.arc(x, y, r, from, to)
    c.stroke()
  }
  return canvasMap(640, 170, (c, w, h) => {
    c.fillStyle = '#211538'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = color
    c.lineWidth = 6
    c.strokeRect(6, 6, w - 12, h - 12)
    c.shadowColor = color
    c.shadowBlur = 14
    c.lineCap = 'round'
    c.fillStyle = color
    if (icon === 'bowl') {
      c.fillRect(40, 84, 90, 7)
      arc(c, 85, 87, 39, 0, Math.PI)
      for (let i = 0; i < 3; i++) {
        const x = 63 + i * 22
        c.beginPath()
        c.moveTo(x, 67)
        c.bezierCurveTo(x + 18, 58, x - 15, 52, x, 33)
        c.stroke()
      }
    } else if (icon === 'tea') {
      c.beginPath()
      c.moveTo(54, 53)
      c.lineTo(65, 130)
      c.lineTo(104, 130)
      c.lineTo(115, 53)
      c.closePath()
      c.stroke()
      c.fillRect(46, 47, 79, 7)
      c.fillRect(95, 28, 8, 20)
      for (let i = 0; i < 3; i++) arc(c, 74 + 12 * i, 116, 2)
      arc(c, 96, 99, 3)
    } else if (icon) {
      for (const [x, y, w, h] of [
        [45, 60, 70, 44],
        [56, 48, 47, 11],
        [38, 79, 84, 35],
        [47, 119, 13, 9],
        [99, 119, 13, 9],
      ])
        c.fillRect(x, y, w, h)
      c.fillStyle = '#281b44'
      c.fillRect(58, 78, 10, 10)
      c.fillRect(94, 78, 10, 10)
    }
    title(c, name, icon ? 376 : 320, 90, Math.min(99, Math.floor((icon ? 676 : 800) / name.length)), color)
  })
}

export const sparkle = () =>
  canvasMap(80, 80, (c) => {
    const g = c.createRadialGradient(40, 40, 1, 40, 40, 40)
    g.addColorStop(0, '#ffffffe0')
    g.addColorStop(0.3, '#ffffff50')
    g.addColorStop(1, '#ffffff00')
    c.fillStyle = g
    c.fillRect(0, 0, 80, 80)
  })

export async function signArt(slot) {
  const response = await fetch(slot.href, {
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(4500),
  })
  if (!response.ok || response.headers.get('Content-Type') !== 'image/png') throw Error('Sign unavailable.')
  const chunks = []
  let length = 0
  for await (const chunk of response.body) {
    if ((length += chunk.length) > 131072) throw Error('Sign too large.')
    chunks.push(chunk)
  }
  const data = new Blob(chunks, { type: 'image/png' })
  if (data.size < 24) throw Error('Missing pixels.')
  const header = new DataView(await data.slice(0, 24).arrayBuffer())
  if (
    header.getUint32(0) !== 0x89504e47 ||
    header.getUint32(16) !== slot.width ||
    header.getUint32(20) !== slot.height
  )
    throw Error('Unexpected image size.')
  const image = await createImageBitmap(data)
  const map = canvasMap(image.width, image.height, (c) => c.drawImage(image, 0, 0))
  map.magFilter = T.NearestFilter
  image.close()
  return map
}

export function localSign({ width, height, rgba }) {
  if (
    ![width, height].every((n) => Number.isInteger(n) && n >= 1 && n <= 128) ||
    typeof rgba !== 'string' ||
    rgba.length !== 4 * Math.ceil((width * height * 4) / 3)
  )
    throw Error('Invalid sign dimensions.')
  const map = canvasMap(width, height, (ctx) => {
    const bytes = Uint8ClampedArray.from(atob(rgba), (c) => c.charCodeAt(0))
    ctx.putImageData(new ImageData(bytes, width, height), 0, 0)
  })
  map.magFilter = T.NearestFilter
  return map
}
