import { short } from './manifest.js'
import { publicEntrance } from '../sdk/links.js'

export function readStorage(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback
  } catch {
    return fallback
  }
}
export function persist(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
export function slot(s = 'main') {
  if (typeof s !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,47}$/.test(s)) throw Error('Invalid slot.')
  return s
}
const icons = ['star', 'gem', 'key', 'flag', 'moon', 'wave', 'badge', 'bolt']
export function item(input, world) {
  return {
    id: slot(input.id),
    icon: icons.includes(input.icon) ? input.icon : 'star',
    name: short(input.name),
    world,
    issued: Date.now(),
    verified: false,
  }
}
// Games act on the code. The message is for people and can change.
export const coded = (code, message) => Object.assign(Error(message), { code })

export class Player {
  constructor() {
    this.listeners = new Set()
    this.identity = null
    this.switch('guest')
  }
  switch(id, profile) {
    this.id = id
    this.key = 'door.local.2:' + id
    this.data = readStorage(this.key, {
      name: 'Traveler',
      color: '#b9f283',
      bag: [],
      history: [],
      stars: [],
      grants: [],
    })
    if (profile) Object.assign(this.data, { name: profile.name, color: profile.color })
    this.changes()
  }
  changes(grants) {
    // A history or bookmark write from a stale tab must never restore an
    // earlier sharing choice. Only setPermissions replaces these grants.
    const changedElsewhere = !grants && this.syncGuestAccess()
    if (grants) this.data.grants = grants
    persist(this.key, this.data)
    this.publish()
    // A local write can run before the browser delivers the storage event.
    if (changedElsewhere) this.externalAccess?.()
  }
  publish() {
    for (const fn of this.listeners) fn()
  }
  syncGuestAccess(fallback = this.data) {
    if (this.id !== 'guest') return false
    const grants = readStorage(this.key, fallback).grants ?? []
    if (JSON.stringify(grants) === JSON.stringify(this.data.grants)) return false
    this.data.grants = grants
    return true
  }
  refreshGuestAccess(key) {
    if ((key && key !== this.key) || !this.syncGuestAccess({})) return
    this.publish()
    this.externalAccess?.()
  }
  get profile() {
    const { name, color } = this.data
    return { name, color }
  }
  get bag() {
    return this.data.bag
  }
  get grants() {
    return this.data.grants
  }
  permitted(origin) {
    return this.grants.find((g) => g.world === origin)?.scopes ?? []
  }
  view(peer) {
    const scopes = this.permitted(peer.origin)
    return {
      player: scopes.includes('profile') ? this.profile : null,
      bag: this.bag.filter((i) => i.world === peer.origin || scopes.includes('inventory')).slice(-128),
    }
  }
  visit(peer, href) {
    href = publicEntrance(href)
    const { name, origin, color } = peer
    this.data.history = [
      { href, name, origin, color, time: Date.now() },
      ...this.data.history.filter((v) => v.href !== href),
    ].slice(0, 36)
    this.changes()
  }
  bookmark(peer, href) {
    href = publicEntrance(href)
    const { name, color, origin } = peer
    const list = this.data.stars.filter((v) => v.href !== href)
    if (list.length === this.data.stars.length) list.unshift({ href, name, origin, color })
    this.data.stars = list.slice(0, 80)
    this.changes()
  }
  setPermissions(world, scopes) {
    const grants = readStorage(this.key, this.data).grants.filter((g) => g.world !== world)
    if (scopes.length) grants.push({ world, scopes })
    this.changes(grants)
  }
  async request(peer, method, args = {}) {
    if (method === 'connect') return this.authorize(peer)
    const world = peer.origin
    if (method === 'inventory') {
      if (!this.permitted(world).includes('inventory'))
        throw coded('permission', 'Inventory permission required.')
      return this.bag
    }
    if (method === 'collect') {
      const next = item(args, world)
      const existing = this.bag.find((i) => i.world === world && i.id === next.id)
      if (existing) return existing
      if (this.bag.filter((i) => i.world === world).length >= 128) throw Error('Item limit reached.')
      this.data.bag.push(next)
      this.changes()
      this.reward?.(next)
      return next
    }
    if (method === 'load' || method === 'save') {
      const group = this.key + ':saves:' + world
      const data = readStorage(group, {}),
        name = slot(args.slot)
      const current = Object.hasOwn(data, name) ? data[name] : { version: 0, data: null }
      if (method === 'load') return current
      if (args.version !== undefined && current.version !== args.version)
        throw coded('conflict', 'A newer save exists.')
      if (!Object.hasOwn(data, name) && Object.keys(data).length >= 32) throw Error('No save slots left.')
      if (args.data !== null && (!args.data || typeof args.data !== 'object' || Array.isArray(args.data)))
        throw Error('Save an object or null.')
      const content = JSON.stringify(args.data)
      if (!content || new TextEncoder().encode(content).length > 65536) throw Error('Save is too large.')
      data[name] = { version: current.version + 1, data: JSON.parse(content), updated: Date.now() }
      if (!persist(group, data)) throw Error('Storage unavailable.')
      return data[name]
    }
    if (method === 'scores' || method === 'submit') {
      const key = this.key + ':scores:' + world + ':' + slot(args.board)
      let best = readStorage(key, 0)
      if (method === 'submit' && Number.isSafeInteger(args.score) && args.score > best) {
        best = args.score
        persist(key, best)
      }
      return best ? [{ mine: true, score: best, name: 'You' }] : []
    }
    throw coded('permission', 'Sign in and grant permission to use this service.')
  }
}
