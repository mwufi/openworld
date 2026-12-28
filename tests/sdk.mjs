import { test } from 'node:test'
import assert from 'node:assert/strict'
import { copyFile, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { packSDK } from '../tools/pack-sdk.mjs'

const exec = promisify(execFile)
const json = async (file) => JSON.parse(await readFile(file, 'utf8'))
const tsc = resolve('tests/sdk/node_modules/typescript/bin/tsc')

test('an independent game installs the MIT SDK offline and opts in to Three.js', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'door-game-'))
  t.after(() => rm(cwd, { force: true, recursive: true }))
  const file = (name) => join(cwd, name)
  await writeFile(file('package.json'), JSON.stringify({ type: 'module', private: true }))
  const archive = await packSDK(cwd)
  const npmArgs = ['--offline', '--ignore-scripts', '--no-audit', '--no-fund']
  await exec('npm', ['install', ...npmArgs, '--cache', file('first-cache'), './door.tgz'], { cwd })
  await exec('npm', ['ci', ...npmArgs, '--cache', file('second-cache')], { cwd })
  const modules = file('node_modules')
  const sdk = file('node_modules/@mwufi/door')
  const pkg = await json(join(sdk, 'package.json'))
  assert.equal(pkg.license, 'MIT')
  assert.equal(pkg.private, true)
  assert.equal(pkg.scripts, undefined)
  assert.equal(await readFile(join(sdk, 'LICENSE'), 'utf8'), await readFile('sdk/LICENSE', 'utf8'))
  assert.deepEqual(
    (await readdir(modules)).filter((n) => n[0] !== '.'),
    ['@mwufi'],
  )
  assert.deepEqual(await readFile(archive), await readFile(await packSDK(cwd)))
  for (const name of Object.values(pkg.exports)) {
    await readFile(join(sdk, name))
    await readFile(join(sdk, name.replace(/\.js$/, '.d.ts')))
  }

  async function compile(name) {
    await copyFile('tests/sdk/' + name + '.ts', file(name + '.ts'))
    try {
      await exec(
        process.execPath,
        [tsc, '--strict', '--target', 'ES2022', '--module', 'NodeNext', name + '.ts'],
        { cwd },
      )
    } catch (err) {
      throw Error(err.stdout + err.stderr)
    }
    return import(pathToFileURL(file(name + '.js')).href)
  }

  await compile('game')
  // Reuse the game's engine for the optional renderer. No global packages.
  await symlink(resolve('node_modules/three'), join(modules, 'three'), 'junction')
  await symlink(resolve('tests/sdk/node_modules/@types'), join(modules, '@types'), 'junction')
  const { add } = await compile('scene')
  const layout = await json('examples/market/layout.json')
  assert.equal(add(await json('examples/market/kit.json'), layout), layout.items.length)
})
