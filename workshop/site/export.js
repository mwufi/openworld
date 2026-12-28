import { unzipSync, zipSync, strToU8 } from 'fflate'
import { address, webAddress, short } from '../../sdk/links.js'
import { marketManifest } from '../../examples/market/manifest.js'
import { isMarket } from '../../examples/market/draw.js'
import { button, el, p, modal, download, textField } from './ui.js'

function exitTo(value, mode, name) {
  if (!value.trim()) return {}
  let url
  try {
    url = mode === 'link' ? webAddress(value) : address(value)
  } catch {
    throw Error(
      'Use a public HTTPS address, or a localhost URL for testing. A live entrance looks like #station.',
    )
  }
  if (url.search || url.href.includes('?'))
    throw Error('Remove all query parameters from the shared address.')
  if (url.hash && !/^#[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(url.hash))
    throw Error('Use a public entrance name like #station. Leave private links out of the game.')
  if (url.origin === location.origin)
    throw Error('Use a separate game site. This address belongs to Workshop.')
  return {
    href: url.href,
    name: name.trim() ? short(name, 40) : 'Exit',
    ...(mode === 'link' ? { mode } : {}),
  }
}

async function bytes(path, type) {
  const response = await fetch(path, {
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.timeout(25000),
  })
  if (!response.ok || response.headers.get('content-type') !== type)
    throw Error('Couldn’t get the game files. Try again.')
  return new Uint8Array(await response.arrayBuffer())
}

export function exportGame(scene, provider, video) {
  const target = textField('Exit URL (optional)', 2048)
  target.input.required = false
  target.input.placeholder = 'https://example.org/game/#pier'
  const name = textField('Door label', 40)
  name.input.required = false
  name.input.placeholder = 'Exit'
  const kind = el('select')
  kind.append(
    new Option('Walk through to another Door game', 'live'),
    new Option('Ask before opening a web page', 'link'),
  )
  const note = el(
    'p',
    'callout',
    'Leave the exit blank to receive visitors without sending them to another game.',
  )
  target.input.oninput = () => {
    let msg = 'Leave the exit blank to receive visitors without sending them to another game.'
    try {
      if (target.input.value) {
        const url = new URL(target.input.value)
        msg = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
          ? 'This destination only works in a local test. Replace it with HTTPS before hosting.'
          : 'The game will connect to ' + url.host + '. Check the address before sharing.'
      }
    } catch {
      msg = 'Include https:// and the game directory.'
    }
    note.textContent = msg
  }
  const save = button(
    'Download site',
    'export',
    async () => {
      const link = exitTo(target.input.value, kind.value, name.input.value)
      const prefix = provider + '/revisions/' + scene.revision
      const zip = await bytes('/game-template.zip', 'application/zip')
      const files = unzipSync(zip)
      const manifest = marketManifest(scene, null, video)
      Object.assign(manifest.doors[1], link)
      files[manifest.preview.poster.slice(2)] = await bytes(prefix + '/poster.png', 'image/png')
      if (video) {
        try {
          files[manifest.preview.video.slice(2)] = await bytes(prefix + '/tour.mp4', 'video/mp4')
        } catch {
          delete manifest.preview.video
        }
      }
      const json = (value) => strToU8(JSON.stringify(value, null, 2) + '\n')
      files['.well-known/door.json'] = json(manifest)
      files['client.json'] = json({
        home: './',
        site: true,
        api: null,
        worlds: [{ href: './', name: manifest.name }],
      })
      files['game.json'] = json({
        kit: isMarket(scene.kit) ? undefined : scene.kit,
        bundled: { revision: scene.revision, layout: scene.layout, sign: scene.assets.sign },
      })
      download(
        'Door-' + (isMarket(scene.kit) ? 'market' : scene.kit.plot) + '-site-v' + scene.revision + '.zip',
        new Blob([zipSync(files, { level: 4 })], { type: 'application/zip' }),
      )
      modal(
        'Your game is packed',
        p('Unzip the folder and run this command there with Node 24.'),
        el('pre', '', 'node serve.mjs'),
        p(
          'Open http://localhost:8090/ to play. For friends on other devices, follow README.md to host the folder on an HTTPS site. Include the hidden .well-known directory.',
        ),
        p('The game uses your approved snapshot. Export again after publishing changes.'),
      )
    },
    'primary',
  )
  modal(
    'Export a playable site',
    p(
      'A complete game with version ' +
        scene.revision +
        ', a guest viewer and a preview. It runs without Workshop.',
    ),
    target.node,
    el('label', 'field', 'Exit behavior', kind),
    name.node,
    note,
    save,
  )
}
