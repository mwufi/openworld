import { isMarket } from '../../examples/market/draw.js'

export function playableFile(template, scene, view = scene) {
  // Copy only the visible layout and pixels. Keys, private notes and links
  // never reach the game, even when saving a standalone build to share.
  const custom = !isMarket(scene.kit)
  const data = JSON.stringify({
    name: scene.name,
    kit: custom ? scene.kit : undefined,
    layout: view.layout,
    sign: view.assets.sign,
  }).replaceAll('<', '\\u003c')
  return template.replace(
    '<script type="application/json" id="district"></script>',
    () => '<script type="application/json" id="district">' + data + '</script>',
  )
}
