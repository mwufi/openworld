import { Player, item, slot, readStorage } from './player.js'
import { Provider, issuerOrigin, accessUpdates, announceAccess } from './provider.js'
import { short } from './manifest.js'
import { publicEntrance } from '../sdk/links.js'

const providerKey = 'door.provider.1'
function cleanItem(raw) {
  const world = issuerOrigin(raw.world)
  return { ...item(raw, world), issued: Number(raw.issued), verified: raw.verified === true }
}
function merge(local, remote) {
  const all = new Map()
  for (const i of [...local, ...remote]) all.set(i.world + '#' + i.id, i)
  return Array.from(all.values()).sort((a, b) => a.issued - b.issued)
}
export class Traveler extends Player {
  constructor(settings) {
    super()
    this.versions = new Map()
    if (settings.api && !settings.site && settings.client === location.origin && window === window.top) {
      this.defaultIssuer = settings.api
      let saved
      try {
        saved = localStorage.getItem(providerKey)
      } catch {}
      this.provider = new Provider(saved || settings.api)
      accessUpdates()?.addEventListener('message', ({ data }) => {
        if (!this.identity || data?.issuer !== this.identity.issuer || data.id !== this.identity.id) return
        if (data.world === null) {
          this.detach()
          this.notice?.('Account deleted in another tab. Playing as a guest.')
        } else if (typeof data.world === 'string') this.refreshAccess(data.world)
      })
    }
  }
  async useProvider(origin) {
    if (!this.provider || this.identity) throw Error('Sign out to switch providers.')
    const next = new Provider(origin)
    await next.discover()
    if (this.identity) throw Error('Sign out to switch providers.')
    this.beforeProviderChange?.()
    this.provider.forget()
    this.provider = next
    try {
      localStorage.setItem(providerKey, next.issuer)
    } catch {}
  }
  get bag() {
    return this.identity ? merge(super.bag, this.items) : super.bag
  }
  get grants() {
    return this.identity ? this.access : super.grants
  }
  view(peer) {
    const view = super.view(peer)
    const scopes = this.permitted(peer.origin)
    if (this.identity && !scopes.includes('inventory') && !scopes.includes('souvenirs')) {
      view.bag = super.bag.filter((i) => i.world === peer.origin)
    }
    return view
  }
  async resume() {
    if (!this.provider?.restore()) return
    try {
      await this.attach()
    } catch (error) {
      this.provider.forget()
      this.notice?.(
        error.status === 401
          ? 'Session expired. Playing as a guest.'
          : 'Service unavailable. Playing as a guest.',
      )
    }
  }
  async signin(method, name, color) {
    if (!this.provider) throw Error('Open the Door browser to sign in.')
    const linking = !!this.identity
    const profile = await this.provider.authenticate(method, name, color)
    if (linking) {
      this.identity = profile
      this.changes()
      return
    }
    try {
      await this.attach()
    } catch (error) {
      this.provider.forget()
      throw error
    }
  }
  async attach() {
    const session = this.provider.session
    const [profile, access, inventory] = await Promise.all(
      ['me', 'grants', 'me/inventory'].map((p) => this.provider.account(p)),
    )
    if (this.provider.session !== session || profile.issuer !== this.provider.issuer)
      throw Error('Session changed.')
    const items = inventory.map(cleanItem)
    const id = this.provider.issuer + '/' + profile.id
    if (this.id !== id) {
      this.beforeSwitch?.()
      this.versions.clear()
      this.identity = profile
      this.access = access
      this.items = items
      this.switch(id, profile)
      this.afterSwitch?.()
    } else {
      this.identity = profile
      this.access = access
      this.items = items
      this.data.name = profile.name
      this.data.color = profile.color
      this.changes()
    }
  }
  async signout(erase = false) {
    if (!this.identity) return
    let failure
    try {
      if (erase) await this.provider.account('me', 'DELETE', { confirm: this.identity.id })
      else await this.provider.account('session', 'DELETE')
    } catch (error) {
      if (erase) throw error
      failure = error
    }
    if (erase) announceAccess(this.identity, null)
    this.detach(erase)
    if (failure && failure.status !== 401)
      this.notice?.('Signed out locally. Your remote session will expire automatically.')
  }
  detach(erase = false) {
    this.beforeSwitch?.()
    this.provider.forget()
    this.versions.clear()
    if (erase) {
      try {
        const keys = Object.keys(localStorage).filter((k) => k === this.key || k.startsWith(this.key + ':'))
        for (const key of keys) localStorage.removeItem(key)
      } catch {}
    }
    this.access = this.items = this.identity = null
    this.switch('guest')
    this.afterSwitch?.()
  }
  async edit(name, color) {
    const profile = { name: short(name, 24), color }
    if (this.identity) {
      const session = this.provider.session
      const updated = await this.provider.account('me', 'PATCH', profile)
      if (session !== this.provider.session) return
      this.identity = updated
    }
    Object.assign(this.data, profile)
    this.changes()
  }
  invalidateAccess(world) {
    this.provider.tickets.delete(world)
    for (const k of this.versions.keys()) if (k.startsWith(world + '/')) this.versions.delete(k)
  }
  async refreshAccess(world) {
    const session = this.provider.session
    this.invalidateAccess(world)
    // Hide previously shared data immediately, including while offline.
    const pending = this.access.filter((grant) => grant.world !== world)
    this.access = pending
    this.publish()
    this.externalAccess?.()
    try {
      const grants = await this.provider.account('grants')
      if (session !== this.provider.session || this.access !== pending) return
      this.access = grants
      this.publish()
    } catch (error) {
      if (session !== this.provider.session || this.access !== pending) return
      if (error.status === 401) return this.detach()
      this.notice?.('Couldn’t check the new permissions. Sharing is paused for this game.')
    }
    this.externalAccess?.()
  }
  async setPermissions(world, scopes) {
    if (!this.identity) return super.setPermissions(world, scopes)
    const session = this.provider.session
    const access = await this.provider.account('grants', 'PUT', { world, scopes })
    if (session !== this.provider.session) return
    this.invalidateAccess(world)
    this.access = access
    announceAccess(this.identity, world)
    this.changes()
    if (scopes.includes('souvenirs')) {
      // Only send past finds from this game after explicit permission.
      const guest = readStorage('door.local.2:guest', {}).bag || []
      const past = merge(guest, super.bag).filter((i) => i.world === world)
      for (const i of past) {
        if (session !== this.provider.session || !this.permitted(world).includes('souvenirs')) return
        await this.collect(world, i, false)
      }
    }
  }
  async collect(world, raw, notify = true) {
    const session = this.provider.session
    const { id, icon, name } = item(raw, world)
    const found = this.items.find((i) => i.world === world && i.id === id)
    if (found) return found
    const next = cleanItem(await this.provider.game(world, 'items', 'POST', { id, icon, name }))
    if (session !== this.provider.session || !this.permitted(world).includes('souvenirs'))
      throw Error('Game access changed.')
    this.items = merge(this.items, [next])
    this.changes()
    if (notify) this.reward?.(next)
    return next
  }
  async cloudSave(world, method, args) {
    const session = this.provider.session
    const name = slot(args.slot)
    const key = world + '/' + name
    const path = 'save?slot=' + name
    const load = () => this.provider.game(world, path)
    const version =
      method === 'save' ? (args.version ?? this.versions.get(key) ?? (await load()).version) : undefined
    if (session !== this.provider.session) throw Error('Session changed.')
    const saved =
      method === 'load'
        ? await load()
        : await this.provider.game(world, path, 'PUT', { version, data: args.data })
    if (session === this.provider.session) this.versions.set(key, saved.version)
    return saved
  }
  async request(peer, method, args = {}) {
    const world = peer.origin
    const scopes = this.permitted(world)
    if (this.identity && scopes.length) {
      if (method === 'ticket') return this.provider.ticket(world)
      if (method === 'collect' && scopes.includes('souvenirs')) return this.collect(world, args)
      if (['load', 'save'].includes(method) && scopes.includes('saves'))
        return this.cloudSave(world, method, args)
      if (scopes.includes('scores')) {
        if (method === 'scores') return this.provider.game(world, 'scores?board=' + slot(args.board))
        if (method === 'submit')
          return this.provider.game(world, 'scores', 'POST', { board: slot(args.board), score: args.score })
      }
    }
    return super.request(peer, method, args)
  }
  async syncBookmarks() {
    const session = this.provider.session
    const { version, data } = await this.provider.account('journal')
    if (session !== this.provider.session) throw Error('Session changed.')
    const all = new Map()
    for (const b of [...this.data.stars, ...(data?.bookmarks || [])]) {
      const url = new URL(publicEntrance(b.href))
      all.set(url.href, { href: url.href, name: short(b.name), origin: url.origin })
    }
    const bookmarks = Array.from(all.values()).slice(0, 80)
    await this.provider.account('journal', 'PUT', { version, data: { ...data, bookmarks } })
    if (session !== this.provider.session) return
    this.data.stars = bookmarks
    this.changes()
  }
}
