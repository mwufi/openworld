import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { account, launch } from './client.js'

test('challenges are one time, bound to an account and a caller, with no chain request', async (t) => {
  const { request, challenge, verify } = await launch(t)
  const wallet = account()
  const { id, options } = await challenge(wallet)
  assert.match(options.message, /localhost:8080 wants you to sign in/)
  assert.match(options.message, /Chain ID: 8453/)
  const sig = await wallet.signMessage({ message: options.message })
  await assert.rejects(verify(id, await account().signMessage({ message: options.message })), { status: 401 })
  await assert.rejects(verify(id, sig), { status: 401 })
  const next = await challenge(wallet)
  const signed = await wallet.signMessage({ message: next.options.message })
  const { token, player } = await verify(next.id, signed)
  assert.ok(!JSON.stringify(player).includes(wallet.address))
  await assert.rejects(verify(next.id, signed), { status: 401 })
  await assert.rejects(request('/v1/me', { token, from: 'https://game.example' }), { status: 403 })
  await assert.rejects(request('/v1/auth/challenge', { body: { method: 'constructor' } }), { status: 400 })
  await request('/v1/session', { method: 'DELETE', token })
  await assert.rejects(request('/v1/me', { token }), { status: 401 })
})

test('initial profile choices only apply to a new account', async (t) => {
  const { request, verify } = await launch(t)
  const wallet = account()
  const start = (color) =>
    request('/v1/auth/challenge', {
      body: { method: 'wallet', name: 'Zen', address: wallet.address, chainId: 8453, color },
    })
  const enter = async (color) => {
    const { id, options } = await start(color)
    return (await verify(id, await wallet.signMessage({ message: options.message }))).player
  }
  await assert.rejects(start('blue'), { status: 400 })
  assert.equal((await enter('#87cbff')).color, '#87cbff')
  assert.equal((await enter('#ffcf75')).color, '#87cbff')
})

test('a second login can be linked without taking over another player', async (t) => {
  const { login, request } = await launch(t)
  const { token, player } = await login()
  const b = account()
  await login(b, token)
  const viaB = await login(b)
  assert.equal(viaB.player.id, player.id)
  const other = await login()
  await assert.rejects(login(b, other.token), { status: 409 })
  assert.equal((await request('/v1/me', { token })).methods.length, 2)
  await request('/v1/me', { method: 'DELETE', token, body: { confirm: player.id } })
  await assert.rejects(request('/v1/me', { token: viaB.token }), { status: 401 })
})

test('WebAuthn requires user verification and names the trusted client', async (t) => {
  const { request, verify } = await launch(t)
  const { id, options } = await request('/v1/auth/challenge', { body: { method: 'register' } })
  assert.equal(options.rp.id, 'localhost')
  assert.equal(options.authenticatorSelection.userVerification, 'required')
  await assert.rejects(verify(id, { id: 'not-a-passkey' }), { status: 401 })
})

test('a profile survives a provider restart', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'door-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'test.sqlite'),
    wallet = account()
  const app = await launch(t, { file })
  const { token, player } = await app.login(wallet)
  await app.request('/v1/me', { method: 'PATCH', token, body: { color: '#00cafe', name: 'Wanderer' } })
  await app.close()
  const second = await launch(t, { file })
  const user = (await second.login(wallet)).player
  assert.equal(user.id, player.id)
  assert.equal(user.name, 'Wanderer')
  assert.equal(user.color, '#00cafe')
})
