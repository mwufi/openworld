// Put the public accounts database back to an earlier moment.
//   node deploy/restore-accounts.mjs --drill                  practice on a throwaway copy
//   node deploy/restore-accounts.mjs --count                  count the accounts and check their history
//   node deploy/restore-accounts.mjs 2026-12-29T03:00:00Z     restore the live accounts
//   node deploy/restore-accounts.mjs --undo BOOKMARK          reverse a restore
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { playersConfig, workersDomain, wrangler } from './players-config.mjs'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const live = 'door-players'
const practice = 'door-players-drill'
const pause = (ms) => new Promise((done) => setTimeout(done, ms))

const [choice, bookmark, ...extra] = process.argv.slice(2)
const time = Date.parse(choice)
const drill = choice === '--drill'
const valid = drill || choice === '--count' || (choice === '--undo' ? !!bookmark : Number.isFinite(time))
if (!valid || extra.length || (bookmark && choice !== '--undo'))
  throw Error('Use --drill, --count, --undo BOOKMARK or a UTC time like 2026-12-29T03:00:00Z.')
// Date.parse reads a time without a zone as local, which could be hours off.
if (Number.isFinite(time) && !/(Z|[+-]\d\d:\d\d)$/.test(choice)) throw Error('End the time with Z for UTC.')

const domain = await workersDomain()
const name = drill ? practice : live
const origin = 'https://' + name + '.' + domain
const run = (args, input) =>
  execFileSync('npx', ['--yes', wrangler, ...args], {
    input,
    stdio: [input === undefined ? 'ignore' : 'pipe', 'inherit', 'inherit'],
  })

// Each run makes its own key and removes it at the end, so nothing is left to leak.
const key = randomBytes(32).toString('hex')
const unlock = () => run(['secret', 'put', 'RESTORE_KEY', '--name', name], key)
const lock = () => run(['secret', 'delete', 'RESTORE_KEY', '--name', name], 'y\n')

const send = (body) =>
  fetch(origin + '/admin/restore', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  })
async function ask() {
  // A new key, and a restarting database, take a few seconds to answer.
  for (let left = 30; ; left--) {
    let problem
    try {
      const response = await send({})
      const reply = await response.json()
      if (response.ok) return reply
      problem = response.status + ' ' + reply.error
    } catch (error) {
      problem = error.message
    }
    if (!left) throw Error('No answer from ' + origin + ': ' + problem)
    await pause(2000)
  }
}
// Some Cloudflare locations learn about a new address or key before others.
// Wait until it answers several times in a row.
async function settle() {
  for (let i = 0; i < 6; i++) {
    await ask()
    await pause(1000)
  }
}
async function once(body) {
  const response = await send(body)
  const reply = await response.json().catch(() => {
    throw Error('Unclear reply (' + response.status + '). Run --count before trying again.')
  })
  if (!response.ok) throw Error(reply.error)
  return reply
}
const find = async (time) => (await once({ time })).bookmark
async function rewind(bookmark) {
  // Prepare it once. Repeating this would replace the undo point.
  const reply = await once({ bookmark })
  console.log('To undo: node deploy/restore-accounts.mjs --undo ' + reply.undo)
  // The restore happens as the database restarts. Restarting twice is harmless.
  let after = reply
  for (let left = 10; after.session === reply.session; left--) {
    if (!left) throw Error('The database did not restart. The restore is prepared but has not happened yet.')
    await send({ restart: true }).catch(() => {})
    await pause(2000)
    after = await ask()
  }
  const { accounts } = after
  console.log('Accounts before: ' + reply.accounts + '. Accounts now: ' + accounts + '.')
  return { ...reply, now: accounts }
}

if (drill) {
  const { account } = await import('../examples/player-service/test/client.js')
  const client = 'https://door-viewer.' + domain
  const dir = 'dist/cloudflare/drill'
  mkdirSync(dir, { recursive: true })
  writeFileSync(dir + '/wrangler.json', JSON.stringify(playersConfig({ name, client, issuer: origin })))
  const post = async (path, body, left = 15) => {
    const response = await fetch(origin + path, {
      method: 'POST',
      headers: { Origin: client, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    // The new address can still show Cloudflare's placeholder page in places.
    if (left && !response.headers.get('Content-Type')?.includes('json')) {
      await pause(2000)
      return post(path, body, left - 1)
    }
    const reply = await response.json()
    if (!response.ok) throw Error(reply.error)
    return reply
  }
  const signIn = async (wallet) => {
    const method = { method: 'wallet', address: wallet.address, chainId: 8453, name: 'Drill' }
    const { id, options } = await post('/v1/auth/challenge', method)
    const response = await wallet.signMessage({ message: options.message })
    return (await post('/v1/auth/verify', { id, response })).player.id
  }
  const expect = (label, ok) => {
    if (!ok) throw Error('Drill failed: ' + label)
    console.log('✓ ' + label)
  }
  try {
    run(['deploy', '--config', dir + '/wrangler.json'])
    unlock()
    await settle()
    const early = account()
    const id = await signIn(early)
    // Cloudflare can't look up a time in a database this new, so save the moment itself.
    const moment = (await ask()).bookmark
    await signIn(account())
    const back = await rewind(moment)
    expect('the restore removed the account made after that moment', back.accounts === 2 && back.now === 1)
    expect('the earlier player signs in to the same account', (await signIn(early)) === id)
    const forward = await rewind(back.undo)
    expect('undo brought both accounts back', forward.now === 2)
  } finally {
    try {
      run(['delete', practice, '--force'])
    } catch {
      console.error('Delete the ' + practice + ' Worker in the Cloudflare dashboard.')
      process.exitCode = 1
    }
  }
} else {
  try {
    unlock()
    await settle()
    if (choice === '--count') {
      const { accounts, bookmark } = await ask()
      console.log('Accounts now: ' + accounts + '. Bookmark for this moment: ' + bookmark)
      const minute = 60 * 1000
      for (const [label, age] of [
        ['10 minutes', 10 * minute],
        ['1 hour', 60 * minute],
        ['1 day', 24 * 60 * minute],
        ['29 days', 29 * 24 * 60 * minute],
      ])
        console.log(label + ' ago: ' + (await find(Date.now() - age).catch((error) => error.message)))
    } else await rewind(choice === '--undo' ? bookmark : await find(time))
  } finally {
    lock()
  }
}
