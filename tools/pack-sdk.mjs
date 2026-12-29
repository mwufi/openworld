import { execFile } from 'node:child_process'
import { mkdir, rename } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

// npm pack uses package.json's file list. Keep one stable local file name
// for Workshop, the guide and people vendoring the SDK in a game.
export async function packSDK(directory) {
  const dest = resolve(directory)
  await mkdir(dest, { recursive: true })
  const args = ['pack', './sdk', '--offline', '--ignore-scripts', '--json', '--pack-destination', dest]
  const npm = process.env.npm_execpath
  const { stdout } = await promisify(execFile)(npm ? process.execPath : 'npm', npm ? [npm, ...args] : args, {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
  })
  // npm 11 prints an array. npm 12 prints an object keyed by package name.
  const [pkg] = Object.values(JSON.parse(stdout))
  const file = join(dest, 'door.tgz')
  await rename(join(dest, pkg.filename), file)
  return file
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  console.log(await packSDK('dist'))
