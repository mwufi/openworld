import { once } from 'node:events'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { provider } from '../server.js'

export const client = 'http://localhost:8080'
export const account = () => privateKeyToAccount(generatePrivateKey())

export async function launch(t, { port = 0, ...params } = {}) {
  const { server } = await provider(params)
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const close = async () => {
    if (server.listening) await new Promise((resolve) => server.close(resolve))
  }
  t.after(close)
  async function request(path, { method, body, token, from = client, headers } = {}) {
    const res = await fetch(base + path, {
      method: method || (body ? 'POST' : 'GET'),
      headers: {
        'content-type': 'application/json',
        Origin: from,
        ...headers,
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    const json = await res.json()
    if (!res.ok) throw Object.assign(new Error(json.error), { status: res.status })
    return json
  }
  const challenge = (wallet, token) =>
    request('/v1/auth/challenge', {
      body: { method: 'wallet', address: wallet.address, chainId: 8453, name: 'Sky' },
      token,
    })
  const verify = (id, response, token) => request('/v1/auth/verify', { body: { id, response }, token })
  async function login(wallet = account(), token) {
    const { id, options } = await challenge(wallet, token)
    return verify(id, await wallet.signMessage({ message: options.message }), token)
  }
  return { request, login, close, challenge, verify, base }
}

export async function permit({ request }, user, world, scopes = ['profile', 'saves']) {
  const token = user.token
  await request('/v1/grants', { token, method: 'PUT', body: { world, scopes } })
  if (!scopes.length) return
  return request('/v1/tickets', { token, body: { world } })
}
