import { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { fail, label, only, textures, validBase, validateScene } from './validation.js'
import { merge } from './merge.js'
import kit from '../examples/market/kit.json' with { type: 'json' }
import layout from '../examples/market/layout.json' with { type: 'json' }

export const protocol = 'door-workshop/1'
const market = { name: 'Night Market', kit, layout }
const random = (n = 12) => randomBytes(n).toString('base64url')
const digest = (value) => createHash('sha256').update(value).digest('hex')
const secret = (prefix) => prefix + '_' + random(32)
const ownerKeyFormat = (key) => typeof key === 'string' && /^dwo_[\w-]{43}$/.test(key)
const day = 24 * 60 * 60 * 1000
const missing = () => fail(404, 'missing', 'This district or version isn’t available.')
const denied = () =>
  fail(403, 'permission', 'This key doesn’t give you access. Ask the owner for a new invite.')
const limit = (message) => fail(429, 'limit', message)
export function matches(key, hash) {
  return (
    !!hash &&
    typeof key === 'string' &&
    key.length < 256 &&
    timingSafeEqual(Buffer.from(digest(key), 'hex'), Buffer.from(hash, 'hex'))
  )
}

export class Repository {
  constructor(file, { now = Date.now, maxProjects = 100, maxRevisions = 128 } = {}) {
    Object.assign(this, { now, maxProjects, maxRevisions })
    this.db = new DatabaseSync(file)
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA foreign_keys=ON;
      PRAGMA busy_timeout=3000;
      PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, owner TEXT, kit TEXT NOT NULL, head INTEGER NOT NULL
      ) STRICT;
      CREATE UNIQUE INDEX IF NOT EXISTS project_owner ON projects(owner);
      CREATE TABLE IF NOT EXISTS creators (
        id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS revisions (
        project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL, layout TEXT NOT NULL, assets TEXT NOT NULL,
        note TEXT NOT NULL, created INTEGER NOT NULL, source INTEGER, change TEXT,
        PRIMARY KEY (project,revision)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS invites (
        project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        id TEXT NOT NULL, token TEXT NOT NULL, base INTEGER NOT NULL,
        expires INTEGER NOT NULL, used TEXT, scope TEXT NOT NULL DEFAULT 'district', PRIMARY KEY (project,id)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS proposals (
        project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        id TEXT NOT NULL, invite TEXT, base INTEGER NOT NULL, layout TEXT NOT NULL,
        assets TEXT NOT NULL, note TEXT NOT NULL, created INTEGER NOT NULL, scope TEXT NOT NULL DEFAULT 'district',
        PRIMARY KEY (project,id)
      ) STRICT;
    `)
    // Existing links were issued for the whole district.
    for (const name of ['invites', 'proposals']) {
      if (!this.one("SELECT 1 FROM pragma_table_info(?) WHERE name='scope'", name))
        this.db.exec('ALTER TABLE ' + name + " ADD COLUMN scope TEXT NOT NULL DEFAULT 'district'")
    }
    if (!this.one("SELECT 1 FROM projects WHERE id = 'market'")) this.create({}, true)
    this.prune()
  }
  one(sql, ...args) {
    return this.db.prepare(sql).get(...args)
  }
  all(sql, ...args) {
    return this.db.prepare(sql).all(...args)
  }
  run(sql, ...args) {
    return this.db.prepare(sql).run(...args)
  }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
  close() {
    this.db.close()
  }

  prune() {
    this.run('DELETE FROM creators WHERE expires <= ?', this.now())
    this.run('DELETE FROM invites WHERE expires <= ?', this.now())
    this.run('DELETE FROM proposals WHERE created <= ?', this.now() - 7 * day)
  }
  project(id) {
    return this.one('SELECT * FROM projects WHERE id=?', id) || missing()
  }
  owner(id, key) {
    const project = this.project(id)
    if (!ownerKeyFormat(key) || !matches(key, project.owner)) denied()
    return project
  }
  ownedProject(key) {
    if (!ownerKeyFormat(key)) denied()
    return this.one('SELECT id,head AS revision FROM projects WHERE owner=?', digest(key)) || denied()
  }
  checkOwnerDigest(value, field = 'Door-Owner-Digest') {
    if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value))
      fail(400, 'ownerDigest', 'Use the lowercase SHA-256 digest of a new owner key.', field)
    if (this.one('SELECT 1 FROM projects WHERE owner=?', value))
      fail(409, 'ownerDigest', 'An active project already uses this owner key. Choose a new key.', field)
    return value
  }
  access(id, key) {
    const p = this.project(id)
    if (ownerKeyFormat(key) && matches(key, p.owner)) return { role: 'owner', base: p.head }
    const invite = this.one(
      'SELECT id,base,expires,used,scope FROM invites WHERE project=? AND token=?',
      id,
      digest(key || ''),
    )
    if (!invite || invite.expires <= this.now()) denied()
    validBase(invite.base, p.head)
    return { role: 'contributor', ...invite }
  }
  // An operator can let a creator start one project without ever receiving
  // that project's owner key or sharing an operator credential.
  grant() {
    this.prune()
    if (this.one('SELECT count(*) AS n FROM creators').n >= 100)
      limit('Revoke an unused creator link before making another.')
    const pass = { id: random(), key: secret('dwc'), expires: this.now() + day }
    this.run('INSERT INTO creators VALUES (?,?,?)', pass.id, digest(pass.key), pass.expires)
    return pass
  }
  creator(key) {
    const row = this.one(
      'SELECT id,expires FROM creators WHERE token=? AND expires>?',
      digest(key || ''),
      this.now(),
    )
    if (!row) fail(403, 'creator', 'This creator link expired or was used. Ask the operator for a new one.')
    return row
  }
  grants() {
    return this.all('SELECT id,expires FROM creators WHERE expires>? ORDER BY expires', this.now())
  }
  cancel(id) {
    this.run('DELETE FROM creators WHERE id=?', id)
    return { revoked: true }
  }
  create(body, sample = false, pass, ownerDigest) {
    only(body, ['name', 'kit', 'layout', 'assets'])
    const { kit, layout } = body.kit === undefined && body.layout === undefined ? market : body
    validateScene(kit, layout)
    const name = label(body.name ?? market.name, 'name', 56)
    const assets = textures(kit, {}, body.assets ?? {})
    const rows = [
      {
        revision: kit.revision,
        layout: JSON.stringify(layout),
        assets: JSON.stringify(assets),
        note: 'First version',
        created: this.now(),
        source: null,
      },
    ]
    return this.insert({ name, kit, rows }, pass, sample, ownerDigest)
  }
  insert({ name, kit, rows }, pass, sample = false, ownerDigest) {
    const head = rows.at(-1).revision
    const id = sample ? 'market' : random()
    const key = sample || ownerDigest !== undefined ? null : secret('dwo')
    return this.transaction(() => {
      // Consume the pass only if all validation and every insert succeed.
      if (pass) this.cancel(this.creator(pass).id)
      // Another request may have claimed the same key during a history upload.
      const owner = sample ? null : this.checkOwnerDigest(key ? digest(key) : ownerDigest)
      if (
        !sample &&
        this.one('SELECT count(*) AS n FROM projects WHERE owner IS NOT NULL').n >= this.maxProjects
      )
        limit('This Workshop has reached its project limit. Ask its operator for space.')
      this.run('INSERT INTO projects VALUES (?,?,?,?,?)', id, name, owner, JSON.stringify(kit), head)
      const write = this.db.prepare('INSERT INTO revisions VALUES (?,?,?,?,?,?,?,NULL)')
      for (const r of rows) write.run(id, r.revision, r.layout, r.assets, r.note, r.created, r.source)
      return key ? { id, ownerKey: key, revision: head } : { id, revision: head }
    })
  }
  // Only published snapshots have public addresses. Never resolve an ID from a draft here.
  read(id, revision) {
    const p = this.project(id)
    const row =
      this.one('SELECT * FROM revisions WHERE project=? AND revision=?', id, revision ?? p.head) || missing()
    return {
      protocol,
      id,
      name: p.name,
      revision: row.revision,
      published: row.created,
      kit: { ...JSON.parse(p.kit), revision: row.revision },
      layout: JSON.parse(row.layout),
      assets: JSON.parse(row.assets),
    }
  }
  review(id, key) {
    this.owner(id, key)
    return {
      history: this.all(
        'SELECT revision,note,created,source FROM revisions WHERE project=? ORDER BY revision DESC',
        id,
      ),
      proposals: this.all(
        'SELECT id,base,note,created,invite,scope FROM proposals WHERE project=? ORDER BY created DESC',
        id,
      ),
      invites: this.all(
        'SELECT id,expires,used,base,scope FROM invites WHERE project=? AND expires>? ORDER BY expires DESC',
        id,
        this.now(),
      ),
    }
  }
  invite(id, key, body) {
    const p = this.owner(id, key)
    only(body, ['base', 'scope'])
    validBase(body.base, p.head)
    const { scope = 'district' } = body
    const slots = JSON.parse(p.kit).textures || []
    if (!['district', 'layout', ...slots.map((slot) => 'texture:' + slot)].includes(scope))
      fail(422, 'scope', 'Choose a district, layout or a texture slot in this kit.', 'scope')
    this.prune()
    if (this.one('SELECT count(*) AS n FROM invites WHERE project=?', id).n >= 24)
      limit('Revoke an existing invite before making another.')
    const invite = { id: random(), base: p.head, scope, expires: this.now() + day, key: secret('dwi') }
    this.run(
      'INSERT INTO invites VALUES (?,?,?,?,?,NULL,?)',
      id,
      invite.id,
      digest(invite.key),
      p.head,
      invite.expires,
      invite.scope,
    )
    return invite
  }
  revoke(id, key, invite) {
    this.owner(id, key)
    return this.transaction(() => {
      this.run('DELETE FROM invites WHERE project=? AND id=?', id, invite)
      this.run('DELETE FROM proposals WHERE project=? AND invite=?', id, invite)
      return { revoked: true }
    })
  }
  rotate(id, key, body = {}) {
    only(body, ['nextOwnerDigest'])
    const { nextOwnerDigest } = body
    return this.transaction(() => {
      const current = this.owner(id, key)
      if (nextOwnerDigest === current.owner)
        fail(400, 'rotation', 'Use the SHA-256 digest of a new owner key.', 'nextOwnerDigest')
      // Older clients ask the provider to generate and return the new key.
      const ownerKey = nextOwnerDigest === undefined ? secret('dwo') : null
      const owner = this.checkOwnerDigest(ownerKey ? digest(ownerKey) : nextOwnerDigest, 'nextOwnerDigest')
      this.run('UPDATE projects SET owner=? WHERE id=?', owner, id)
      this.run('DELETE FROM invites WHERE project=?', id)
      this.run('DELETE FROM proposals WHERE project=?', id)
      return ownerKey ? { ownerKey } : { rotated: true }
    })
  }
  propose(id, key, body) {
    const who = this.access(id, key)
    only(body, ['layout', 'note', 'assets', 'mergeOnto'])
    const current = this.read(id)
    const { kit, assets, revision, layout: live } = current
    const { layout } = body
    const note = label(body.note, 'note', 100)
    if (body.mergeOnto !== undefined) {
      // An owner importing an old offline file can stage a combined proposal.
      // An expired contributor cannot use this to extend an invitation.
      if (who.role !== 'owner') denied()
      validBase(body.mergeOnto, revision)
      if (!Number.isSafeInteger(layout?.base) || layout.base < 0 || layout.base >= revision)
        fail(409, 'base', 'Choose a file from an earlier version.')
      const before = this.read(id, layout.base)
      validateScene(before.kit, layout)
      const pending = { layout, assets: textures(kit, before.assets, body.assets ?? {}) }
      const next = merge(before, current, pending)
      const edits = Object.fromEntries((kit.textures || []).map((name) => [name, next.assets[name] ?? null]))
      return this.propose(id, key, { layout: next.layout, assets: edits, note })
    }
    const { cost } = validateScene(kit, layout)
    const next = textures(kit, assets, body.assets ?? {})
    // Compare the merged snapshot so that sending an unmodified checkout is safe.
    // Omitting a texture means keep it. An explicit null means remove it.
    const scope = who.scope ?? 'district'
    if (scope !== 'district') {
      if (scope !== 'layout' && !isDeepStrictEqual(layout, live))
        fail(403, 'scope', 'This invite only covers artwork. Keep the published layout.', 'layout')
      for (const slot of kit.textures ?? []) {
        if (scope !== 'texture:' + slot && !isDeepStrictEqual(assets[slot], next[slot]))
          fail(403, 'scope', 'This invite doesn’t allow changes to ' + slot + '.', 'assets.' + slot)
      }
    }
    const author = who.id ?? null
    const change = digest(JSON.stringify([id, author, layout, next, note])).slice(0, 32)
    if (who.used && who.used !== change) fail(409, 'used', 'This invite has already been used.')
    const saved = { id: change, base: revision, cost }
    if (this.one('SELECT 1 FROM proposals WHERE project=? AND id=?', id, change)) return saved
    if (who.used) fail(409, 'used', 'This invite has already been used.')
    if (this.one('SELECT count(*) AS n FROM proposals WHERE project=?', id).n >= 24)
      limit('Review some existing proposals first.')
    return this.transaction(() => {
      if (author) {
        const result = this.run(
          'UPDATE invites SET used=? WHERE project=? AND id=? AND used IS NULL AND expires>?',
          change,
          id,
          author,
          this.now(),
        )
        if (result.changes !== 1) denied()
      }
      this.run(
        'INSERT INTO proposals VALUES (?,?,?,?,?,?,?,?,?)',
        id,
        change,
        author,
        revision,
        JSON.stringify(layout),
        JSON.stringify(next),
        note,
        this.now(),
        scope,
      )
      return saved
    })
  }
  proposal(id, key, change) {
    this.owner(id, key)
    const row = this.one('SELECT * FROM proposals WHERE project=? AND id=?', id, change) || missing()
    const { layout, assets, ...summary } = row
    return { ...summary, layout: JSON.parse(layout), assets: JSON.parse(assets) }
  }
  decline(id, key, change) {
    this.owner(id, key)
    this.run('DELETE FROM proposals WHERE project=? AND id=?', id, change)
    return { declined: true }
  }
  previewMerge(id, key, change) {
    const draft = this.proposal(id, key, change)
    const current = this.read(id)
    const base = current.revision
    if (draft.base >= base) fail(409, 'base', 'This proposal is already based on the current release.')
    const next = merge(this.read(id, draft.base), current, draft)
    const check = digest(JSON.stringify([id, change, base, next.layout, next.assets]))
    return { ...draft, ...next, from: draft.base, base, merge: check }
  }
  publish(id, key, change, body) {
    this.owner(id, key)
    only(body, ['base', 'merge'])
    const combined = body.merge !== undefined
    if (combined && (typeof body.merge !== 'string' || !/^[0-9a-f]{64}$/.test(body.merge)))
      fail(400, 'merge', 'Use the checksum from the reviewed combination.')
    const receipt = combined ? change + ':' + body.merge : change
    return this.transaction(() => {
      // A lost HTTP response may cause a retry. It must never republish old work.
      const prior = this.one('SELECT revision FROM revisions WHERE project=? AND change=?', id, receipt)
      if (prior && body.base === prior.revision - 1) return { revision: prior.revision }
      validBase(body.base, this.project(id).head)
      const draft = combined ? this.previewMerge(id, key, change) : this.proposal(id, key, change)
      if (combined && body.merge !== draft.merge)
        fail(409, 'merge', 'Review the current combination before publishing.')
      validBase(draft.base, body.base)
      return this.commit(id, body.base, draft, draft.note, null, change, receipt)
    })
  }
  restore(id, key, body) {
    this.owner(id, key)
    only(body, ['base', 'revision'])
    if (!Number.isSafeInteger(body.revision) || body.revision < 0)
      fail(400, 'revision', 'Choose a published version.')
    return this.transaction(() => {
      validBase(body.base, this.project(id).head)
      if (body.base === body.revision) fail(409, 'current', 'That version is already live.')
      return this.commit(
        id,
        body.base,
        this.read(id, body.revision),
        'Restore version ' + body.revision,
        body.revision,
        null,
      )
    })
  }
  commit(id, base, snapshot, note, source, change, receipt = change) {
    const revision = base + 1
    const { kit } = this.read(id)
    if (this.one('SELECT count(*) AS n FROM revisions WHERE project=?', id).n >= this.maxRevisions)
      limit('Export this project or ask its operator to raise the revision limit.')
    const layout = { ...snapshot.layout, base: revision }
    validateScene({ ...kit, revision }, layout)
    const assets = textures(kit, {}, snapshot.assets)
    const applied = this.run('UPDATE projects SET head=? WHERE id=? AND head=?', revision, id, base)
    if (applied.changes !== 1) fail(409, 'stale', 'Review the latest revision first.')
    this.run(
      'INSERT INTO revisions VALUES (?,?,?,?,?,?,?,?)',
      id,
      revision,
      JSON.stringify(layout),
      JSON.stringify(assets),
      note,
      this.now(),
      source,
      receipt,
    )
    this.run('DELETE FROM invites WHERE project=?', id)
    if (change) this.run('DELETE FROM proposals WHERE project=? AND id=?', id, change)
    return { revision }
  }
  remove(id, key, admin = false) {
    const p = admin ? this.project(id) : this.owner(id, key)
    if (!p.owner) denied()
    this.run('DELETE FROM projects WHERE id=?', id)
    return { deleted: true }
  }
}
