import kit from '../../examples/market/kit.json' with { type: 'json' }
import market from '../../examples/market/layout.json' with { type: 'json' }
import { checkPlot } from '../../sdk/plot.js'
import { drawDistrict } from '../../examples/market/draw.js'

// The drawing shares the example's kit, footprints and actual validation.
// A lightweight isometric view also works in a browser without WebGL.
export function illustration(canvas, status) {
  const c = canvas.getContext('2d')
  function render(choice) {
    const items = choice === 'empty' ? [] : market.items.slice()
    if (choice === 'blocked') for (let x = 0; x < 7; x++) items.push({ piece: 'lantern', x, z: 3, turn: 0 })
    const result = checkPlot(kit, { ...market, items })
    drawDistrict(c, kit, items, result, { blocked: choice === 'blocked' })
    status.classList.toggle('bad', !result.ok)
    status.textContent = result.ok
      ? 'Path open  ·  ' + items.length + ' objects  ·  ' + result.cost + ' / ' + kit.budget + ' points'
      : result.error.message
  }
  for (const button of document.querySelectorAll('[data-scene]'))
    button.onclick = () => {
      for (const b of document.querySelectorAll('[data-scene]'))
        b.setAttribute('aria-pressed', String(b === button))
      render(button.dataset.scene)
    }
  render('live')
}
