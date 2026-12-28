// Bundled into the local guide at build time. No upload, external service
// or runtime dependency is required to create or play a starter.
import { strToU8, zipSync } from 'fflate'

const button = document.getElementById('starter')
const form = document.getElementById('builder')
const manifest = document.getElementById('manifest-code')
const template = __DOOR_FILES__
function validate() {
  button.disabled = document.getElementById('download').hidden
}
form.addEventListener('input', validate)
validate()
button.hidden = false
document.getElementById('starter-tip').hidden = false
button.addEventListener('click', () => {
  const files = {}
  for (const [path, contents] of Object.entries(template)) files[path] = strToU8(contents)
  files['.well-known/door.json'] = strToU8(manifest.textContent + '\n')
  const zip = new Blob([zipSync(files)], { type: 'application/zip' })
  const link = document.createElement('a')
  link.download = 'Door-starter.zip'
  link.href = URL.createObjectURL(zip)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
})
