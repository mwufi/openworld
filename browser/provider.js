import { address } from './manifest.js'
import { coded } from './player.js'

// Only the top-level Door client calls these methods. Nothing on a game port
// can supply a provider, a route, an account token or a wallet method.
const sessionKey = 'door.session.1'

// Same-origin tabs can signal a change. Each tab still gets its own grants
// from the provider. Never put a credential or permissions on this channel.
let updates
export function accessUpdates() {
  try {
    if (window.BroadcastChannel) return (updates ??= new window.BroadcastChannel('door.access.1'))
  } catch {
    // Browser storage isolation can disable cross-tab notifications.
  }
}
export function announceAccess({ issuer, id }, world) {
  accessUpdates()?.postMessage({ issuer, id, world })
}
export function issuerOrigin(value) {
  const url = address(value)
  if (url.href !== url.origin + '/') throw Error('Use the provider origin without a path.')
  return url.origin
}
export function walletMessage({ message, address: owner }, { host, issuer, account, chainId, link }) {
  if (
    typeof owner !== 'string' ||
    !/^0x[\da-f]{40}$/i.test(owner) ||
    owner.toLowerCase() !== account.toLowerCase()
  )
    throw Error('The wallet address changed.')
  const statement = link
    ? 'Link this wallet to your Door player.'
    : 'Sign in to Door. This does not authorize a transaction.'
  const header = [
    host + ' wants you to sign in with your Ethereum account:',
    owner,
    '',
    statement,
    '',
    'URI: ' + issuer + '/',
    'Version: 1',
    'Chain ID: ' + chainId,
    '',
  ].join('\n')
  const fields = /^Nonce: [a-f0-9]{32}\nIssued At: ([\dT:.\-]+Z)\nExpiration Time: ([\dT:.\-]+Z)$/.exec(
    message?.slice(header.length),
  )
  const issued = Date.parse(fields?.[1]),
    expires = Date.parse(fields?.[2])
  if (
    !message?.startsWith(header) ||
    !fields ||
    !Number.isFinite(issued) ||
    !(expires > Date.now()) ||
    expires - issued > 181000 ||
    issued > Date.now() + 30000
  )
    throw Error('Unexpected wallet sign-in request.')
  return '0x' + Array.from(new TextEncoder().encode(message), (b) => b.toString(16).padStart(2, '0')).join('')
}

// Tell a game whether asking the player, retrying or reloading could help.
export function failureCode(status) {
  if (status === 401 || status === 403) return 'permission'
  if (status === 409) return 'conflict'
  if (status === 429 || status >= 500) return 'offline'
}

export class Provider {
  constructor(issuer) {
    this.issuer = issuerOrigin(issuer)
    this.tickets = new Map()
    this.session = null
  }
  async send(path, method = 'GET', body, token) {
    const headers = {}
    if (token) headers.Authorization = 'Bearer ' + token
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    let response
    try {
      response = await fetch(this.issuer + path, {
        method,
        headers,
        body: JSON.stringify(body),
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(7000),
      })
    } catch {
      throw coded('offline', 'Can’t reach ' + this.issuer + '. You can still play as a guest.')
    }
    let data
    try {
      data = await response.json()
    } catch {
      throw coded('offline', 'The player service sent an unreadable response.')
    }
    if (!response.ok)
      throw Object.assign(coded(failureCode(response.status), data.error || 'Request failed.'), {
        status: response.status,
      })
    return data
  }
  async discover() {
    const doc = await this.send('/.well-known/door-provider.json')
    if (doc?.protocol !== 'door-identity/1' || doc.issuer !== this.issuer || doc.client !== location.origin)
      throw Error('This service isn’t configured for ' + location.origin + '.')
    return doc
  }
  restore() {
    try {
      const stored = JSON.parse(sessionStorage.getItem(sessionKey))
      if (stored?.issuer === this.issuer && stored.expires > Date.now() && stored.token) {
        this.session = stored
        return true
      }
    } catch {}
    return false
  }
  forget() {
    this.tickets.clear()
    this.session = null
    try {
      sessionStorage.removeItem(sessionKey)
    } catch {}
  }
  account(path, method, body) {
    if (!this.session) throw Error('Sign in again.')
    return this.send('/v1/' + path, method, body, this.session.token)
  }
  async authenticate(method, name, color) {
    const prior = this.session
    const ethereum = window.ethereum
    const body = { method, name }
    if (method === 'register' && !prior && color) body.color = color
    if (method === 'wallet') {
      if (!ethereum?.request) throw Error('Open Door in a browser with an Ethereum wallet or use a passkey.')
      const [account] = await ethereum.request({ method: 'eth_requestAccounts' })
      if (!account) throw Error('Select an account in your wallet.')
      body.address = account
      body.chainId = Number(await ethereum.request({ method: 'eth_chainId' }))
    }
    const info = await this.discover()
    if (!info.methods.includes(method)) throw Error('This provider doesn’t support this sign-in method.')
    const { id, options } = await this.send('/v1/auth/challenge', 'POST', body, prior?.token)
    let response
    if (method === 'wallet') {
      const hex = walletMessage(options, {
        host: location.host,
        issuer: this.issuer,
        account: body.address,
        chainId: body.chainId,
        link: !!prior,
      })
      response = await ethereum.request({ method: 'personal_sign', params: [hex, body.address] })
    } else {
      if (!window.PublicKeyCredential)
        throw Error('Passkeys require a compatible browser on HTTPS or localhost.')
      const { startRegistration, startAuthentication } = await import('@simplewebauthn/browser')
      const start = method === 'register' ? startRegistration : startAuthentication
      response = await start({ optionsJSON: options })
    }
    if (prior !== this.session) throw Error('Sign-in canceled.')
    const result = await this.send('/v1/auth/verify', 'POST', { id, response }, prior?.token)
    if (prior !== this.session) throw Error('Sign-in canceled.')
    if (!prior) {
      if (!result.token || result.player.issuer !== this.issuer) throw Error('Unexpected player service.')
      this.session = { issuer: this.issuer, token: result.token, expires: result.expires }
      try {
        sessionStorage.setItem(sessionKey, JSON.stringify(this.session))
      } catch {}
    }
    return result.player
  }
  async ticket(world) {
    const prior = this.session
    const existing = this.tickets.get(world)
    if (existing) {
      const ticket = await existing
      if (ticket.expires > Date.now() + 15000) return ticket
    }
    const pending = this.account('tickets', 'POST', { world }).then((ticket) => {
      if (
        ticket.world !== world ||
        ticket.issuer !== this.issuer ||
        !ticket.token ||
        !prior ||
        prior !== this.session ||
        this.tickets.get(world) !== pending
      )
        throw Error('Game access changed.')
      return ticket
    })
    this.tickets.set(world, pending)
    try {
      return await pending
    } catch (error) {
      if (this.tickets.get(world) === pending) this.tickets.delete(world)
      throw error
    }
  }
  async game(world, path, method, body) {
    const ticket = await this.ticket(world)
    try {
      return await this.send('/v1/' + path, method, body, ticket.token)
    } catch (error) {
      if ([401, 403].includes(error.status)) this.tickets.delete(world)
      throw error
    }
  }
}
