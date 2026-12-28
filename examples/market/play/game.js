import { startMarket } from './engine.js'
import { createDoor } from '../../../sdk/door.js'
import { loadDistrict } from '../../../sdk/workshop.js'
import { checkPlot } from '../../../sdk/plot.js'
import { localSign, signArt } from './art.js'
import kit from '../kit.json' with { type: 'json' }
import layout from '../layout.json' with { type: 'json' }

const door = createDoor()
const canvas = document.querySelector('canvas')
if (window === window.top) location.replace('../')
else
  start().catch((error) => {
    console.warn('District could not start.', error.message)
    door.fail()
  })

async function start() {
  const {
    project,
    bundled,
    kit: rules = kit,
    fallback = layout,
  } = await fetch('../game.json', {
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
  }).then((r) => r.json())
  let district, art
  if (bundled) {
    // The exported site has no provider dependency, even on a fresh device.
    const trusted = { ...rules, revision: bundled.revision }
    const result = checkPlot(trusted, bundled.layout)
    if (!result.ok) throw Error(result.error.message)
    district = { ...result, kit: trusted, layout: bundled.layout, revision: bundled.revision }
    art = bundled.sign ? localSign(bundled.sign) : null
  } else {
    // The game host fixes the allowed geometry. A provider can only move
    // approved pieces within that kit and may be unavailable at startup.
    district = await loadDistrict(project, rules).catch(() => {
      const result = checkPlot(rules, fallback)
      if (!result.ok) throw Error(result.error.message)
      return { kit: rules, layout: fallback, ...result, fallback: true, assets: {} }
    })
    art = district.assets.sign ? await signArt(district.assets.sign).catch(() => null) : null
  }
  startMarket(door, canvas, district, art, !!bundled)
}
