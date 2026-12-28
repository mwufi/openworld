// Replace this function with your engine's camera and render loop.
// This little test range is just a series of lines in world coordinates.
const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d')
export function draw(p, clubhouse = true) {
  if (canvas.width !== innerWidth || canvas.height !== innerHeight) {
    canvas.width = innerWidth
    canvas.height = innerHeight
  }
  const w = canvas.width,
    h = canvas.height
  const f = h / (2 * Math.tan((p.fov * Math.PI) / 360))
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw)
  const a = Math.sin(p.pitch),
    b = Math.cos(p.pitch)
  function screen(x, y, z) {
    const dx = x - p.x,
      dy = y - p.y,
      dz = z - p.z
    const d = -s * dx - c * dz
    const depth = b * d + a * dy
    return depth < 0.02
      ? null
      : [w * 0.5 + (f * (c * dx - s * dz)) / depth, h * 0.5 - (f * (b * dy - a * d)) / depth]
  }
  function line(color, width, u, v) {
    if (!u || !v) return
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(...u)
    ctx.lineTo(...v)
    ctx.stroke()
  }
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#0e193f')
  sky.addColorStop(0.48, '#254f75')
  sky.addColorStop(1, '#09172a')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)
  for (let i = -15; i <= 15; i++) {
    for (let j = -10; j < 18; j++) {
      const from = screen(i, 0, j)
      line('#458eac', 1, from, screen(i + 1, 0, j))
      line('#458eac', 1, from, screen(i, 0, j + 1))
    }
  }
  for (const z of [0, 8]) {
    const ink = z === 0 ? '#c5fba4' : '#ffbaca'
    for (const x of [-1.82, 1.82]) line(ink, 6, screen(x, 0, z), screen(x, 3.1, z))
    const arch = (i) =>
      screen(Math.cos(i * 0.05 * Math.PI) * 1.82, 3.1 + Math.sin(i * 0.05 * Math.PI) * 1.82, z)
    for (let i = 0; i < 20; i++) line(ink, 6, arch(i), arch(i + 1))
    const center = screen(0, 1.7, z)
    if (clubhouse && z === 0 && center) {
      ctx.font = 'bold 19px monospace'
      ctx.textAlign = 'center'
      ctx.fillStyle = ink
      ctx.fillText('CLUBHOUSE ↗', ...center)
    }
  }
}
