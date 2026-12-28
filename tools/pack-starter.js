// Bundled into the local guide at build time. No upload, external service
// or runtime dependency is required to create or play a starter.
import { strToU8, zipSync } from 'fflate'

const button = document.getElementById('starter')
const form = document.getElementById('builder')
const manifest = document.getElementById('manifest-code')
const template = __DOOR_FILES__
let busy = false
function validate() {
  button.disabled = busy || document.getElementById('download').hidden
}
form.addEventListener('input', validate)
validate()
button.hidden = false
document.getElementById('starter-tip').hidden = false
button.addEventListener('click', async () => {
  busy = true
  validate()
  try {
    const json = manifest.textContent
    const { preview } = JSON.parse(json)
    const files = {}
    for (const [path, contents] of Object.entries(template)) files[path] = strToU8(contents)
    files['.well-known/door.json'] = strToU8(json + '\n')
    const media = Object.entries(preview || {}).map(([kind, path]) => [
      path.slice(2),
      document.getElementById(kind).files[0],
    ])
    for (const [path, file] of media) {
      files[path] = [new Uint8Array(await file.arrayBuffer()), { level: 0 }]
    }
    const zip = new Blob([zipSync(files)], { type: 'application/zip' })
    const link = document.createElement('a')
    link.download = 'Door-starter.zip'
    link.href = URL.createObjectURL(zip)
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  } catch {
    document.getElementById('problem').textContent =
      'Couldn’t package this game. Select the preview files again or clear them and retry.'
  } finally {
    busy = false
    validate()
  }
})
