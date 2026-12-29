// Turn Vite's static site into one downloadable file, including the Godot
// export. Only Godot's own asset resolver changes. Browser fetch stays intact.
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../../dist/', import.meta.url)))
const text = (file) => read(file, 'utf8')
const notices = text('coast/licenses.txt')
const gardenNotices = text('garden/licenses.txt')
const packed = {}
for (const ext of ['wasm', 'pck']) {
  const file = 'world.' + ext
  packed[file] = gzipSync(read('garden/' + file), { level: 9 }).toString('base64')
}
const loader = `
const embedded=${JSON.stringify(packed)}
function unpack(file,type){
  const bytes=Uint8Array.from(atob(embedded[file]),x=>x.charCodeAt(0))
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),{
    headers:{'Content-Type':type}
  })
}
// No top-level await. Register the message listener before iframe load.
const audioURLs={}
for(const [file,code] of Object.entries(${JSON.stringify({
  'world.audio.worklet.js': text('garden/world.audio.worklet.js'),
  'world.audio.position.worklet.js': text('garden/world.audio.position.worklet.js'),
})})){
  audioURLs[file]=URL.createObjectURL(new Blob([code],{type:'text/javascript'}))
}
`
const original = text('garden/world.js')
if (!original.includes('return fetch(file).then(')) throw Error('Unexpected Godot fetch implementation')
const engine = original
  .replace(
    'return fetch(file).then(',
    `
    return Promise.resolve(unpack(file,file.endsWith('.wasm')?'application/wasm':'application/octet-stream')).then(`,
  )
  .replace(/return (\x60\$\{loadPath\}\.audio[^\x60]*\x60);/g, 'return audioURLs[$1];')
function inline(code) {
  return '<script type="module">' + code.replace(/<\/script/gi, '<\\/script') + '</script>'
}
const guest = text('garden/index.html')
  .replace(/<script src="[^"]+"><\/script>/g, '')
  .replace(
    '</body>',
    () =>
      inline([loader, engine, text('garden/doorway.js'), text('garden/game.js')].join('\n')) +
      '<script type="text/plain" id="licenses">' +
      gardenNotices +
      '</script></body>',
  )
const site = text('coast/index.html')
const client = text('coast/' + site.match(/type="module"[^>]*src="([^"]+)"/)[1])
const style = text('coast/' + site.match(/rel="stylesheet"[^>]*href="([^"]+)"/)[1])
const html = site
  .replace(/<script type="module".*?<\/script>/, '')
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + style + '</style>')
  .replace(
    '</body>',
    () =>
      inline('window.bundledWorld=' + JSON.stringify(guest) + ';\n' + client) +
      '<script type="text/plain" id="licenses">' +
      notices +
      '</script></body>',
  )
write('Doorway.html', html)
console.log('Offline build', (Buffer.byteLength(html) / 1048576).toFixed(1), 'MiB')
