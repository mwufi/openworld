import { $, button, el, tool, download } from './ui.js'
import { isMarket } from '../../examples/market/draw.js'

let template
async function room() {
  const embedded = $('room-template')
  if (embedded) return JSON.parse(embedded.textContent)
  const response = await fetch('/playtest.json', {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw Error('Couldn’t load the playtest. Try again.')
  return response.json()
}

export async function playtest(scene, view, mode) {
  const revision = view.layout.base
  const title = {
    live: 'Live v' + revision,
    version: 'Version ' + revision,
    draft: 'Draft',
    proposal: 'Proposal',
    combined: 'Combined edits',
  }[mode]
  // Copy only the visible layout and pixels. Keys, private notes and links
  // never reach the game, even when saving a standalone build to share.
  const custom = !isMarket(scene.kit)
  const data = JSON.stringify({
    name: scene.name,
    kit: custom ? scene.kit : undefined,
    layout: view.layout,
    sign: view.assets.sign,
  }).replaceAll('<', '\\u003c')
  template ??= await room()
  const html = template.replace(
    '<script type="application/json" id="district"></script>',
    () => '<script type="application/json" id="district">' + data + '</script>',
  )
  const dialog = el('dialog', 'playtest')
  dialog.setAttribute('aria-label', 'Playtest')
  const frame = el('iframe')
  frame.title = 'Playtest ' + title
  frame.sandbox = 'allow-scripts'
  frame.referrerPolicy = 'no-referrer'
  frame.srcdoc = html
  const quit = tool('Close playtest', 'close', () => dialog.close())
  const save = button('Save HTML', 'export', () => {
    download(
      'Door-' + scene.kit.plot + '-' + mode + '-v' + revision + '.html',
      new Blob([html], { type: 'text/html' }),
    )
  })
  save.title = 'Save this playtest as a single HTML file to play offline'
  const header = el('div', 'panel-row', el('strong', '', title), el('div', 'actions', save, quit))
  const note = el(
    'p',
    '',
    custom
      ? 'Private model · ' +
          (scene.kit.meters === 2
            ? 'Exits and saves are off.'
            : 'Tiles are 2 m here and ' + scene.kit.meters + ' m in your game kit.') +
          ' Save HTML to share offline.'
      : 'Private playtest · Exits and saves are off. Share the HTML file to let a friend play this version offline.',
  )
  dialog.append(header, frame, note)
  document.body.append(dialog)
  dialog.onclose = () => dialog.remove()
  frame.onload = () => frame.focus()
  dialog.showModal()
}
