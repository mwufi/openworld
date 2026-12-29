// One machine-readable description serves the local editor and independent
// providers. Keep the small read contract usable without any write operations.
const object = (properties, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})
const ref = (name) => ({ $ref: '#/components/schemas/' + name })
const list = (items, maxItems) => ({ type: 'array', items, ...(maxItems && { maxItems }) })
const map = (additionalProperties) => ({ type: 'object', additionalProperties })
const int = (minimum, maximum) => ({ type: 'integer', minimum, maximum })
const text = (maxLength) => ({ type: 'string', minLength: 1, maxLength })
const identifier = { ...text(48), pattern: '^[a-z][a-z0-9-]{0,47}$' }
const id = { type: 'string', pattern: '^[A-Za-z0-9_-]{16}$' }
const project = { type: 'string', pattern: '^(market|[A-Za-z0-9_-]{16})$' }
const change = { type: 'string', pattern: '^[0-9a-f]{32}$' }
const merge = {
  type: 'string',
  pattern: '^[0-9a-f]{64}$',
  description: 'Checksum of the exact merged proposal shown to the owner.',
}
const revision = int(0, 2000000000)
const time = { type: 'integer', description: 'Milliseconds since the Unix epoch' }
const coord = { ...list(int(0, 63), 2), minItems: 2 }
const target = { format: { const: 'door-plot/draft-1' }, kit: identifier, plot: identifier }
const size = { width: int(1, 128), height: int(1, 128) }
const slot = { ...text(32), pattern: '^[a-z][a-z0-9-]*$', not: { const: 'constructor' } }
const scope = {
  type: 'string',
  pattern: '^(district|layout|texture:[a-z][a-z0-9-]{0,31})$',
  default: 'district',
}
const key = (prefix) => ({ type: 'string', pattern: '^' + prefix + '_[A-Za-z0-9_-]{43}$' })
const ownerDigest = {
  type: 'string',
  pattern: '^[0-9a-f]{64}$',
  description: 'Lowercase SHA-256 hex of a fresh dwo_ key including the prefix. Save the key before sending.',
}
const ownerHeader = {
  in: 'header',
  name: 'Door-Owner-Digest',
  required: false,
  schema: ownerDigest,
  description: 'When ownerRecovery is available, supply this digest to keep the owner key on your device.',
}
const name = text(56),
  note = text(100)
const proposal = {
  id: change,
  base: revision,
  created: time,
  invite: { anyOf: [id, { type: 'null' }] },
  note,
  scope,
}
const snapshot = {
  protocol: { const: 'door-workshop/1' },
  id: project,
  name,
  revision,
  published: time,
  kit: ref('Kit'),
  layout: ref('Layout'),
}
const assets = { ...map(ref('Image')), propertyNames: slot, maxProperties: 8 }
const pass = { id, expires: time }
const invite = { ...pass, base: revision, scope, used: { anyOf: [change, { type: 'null' }] } }
const schemas = {
  Error: object({
    error: object({ code: text(80), message: text(1024), path: text(200) }, ['code', 'message']),
  }),
  Kit: object(
    {
      ...target,
      revision,
      columns: int(1, 64),
      rows: int(1, 64),
      meters: { type: 'number', exclusiveMinimum: 0, maximum: 100 },
      entry: coord,
      exit: coord,
      reserved: list(coord, 4096),
      budget: int(1, 10000),
      pieces: {
        ...list(object({ id: identifier, width: int(1, 64), depth: int(1, 64), cost: int(1, 10000) }), 128),
        minItems: 1,
      },
      textures: { ...list(slot, 8), uniqueItems: true },
    },
    [
      ...Object.keys(target),
      'revision',
      'columns',
      'rows',
      'meters',
      'entry',
      'exit',
      'reserved',
      'budget',
      'pieces',
    ],
  ),
  Layout: object({
    ...target,
    base: revision,
    items: list(object({ piece: identifier, x: int(0, 63), z: int(0, 63), turn: int(0, 3) }), 4096),
  }),
  Image: object({
    ...size,
    rgba: {
      ...text(87384),
      contentEncoding: 'base64',
      description: 'RGBA bytes in row order from top left. Each channel is 8 bits.',
    },
  }),
  District: object(
    {
      ...snapshot,
      assets: map(object({ ...size, href: text(512) })),
      preview: object({ poster: text(512), video: text(512) }, ['poster']),
    },
    [...Object.keys(snapshot), 'assets'],
  ),
  Source: object({ ...snapshot, assets }),
  Unreal: list(
    object({
      Name: text(32),
      Piece: identifier,
      X: { type: 'number' },
      Y: { type: 'number' },
      Z: { type: 'number' },
      Yaw: { type: 'number' },
    }),
  ),
  Create: {
    ...object({ name, kit: ref('Kit'), layout: ref('Layout'), assets }, []),
    dependentRequired: { kit: ['layout'], layout: ['kit'] },
    description: 'Use an empty object for Night Market, or supply a matching kit and layout.',
  },
  OwnedProject: object({ id, revision }),
  Created: {
    description:
      'With Door-Owner-Digest, the response contains only id and revision. Otherwise it includes a generated ownerKey.',
    oneOf: [ref('OwnedProject'), object({ id, ownerKey: key('dwo'), revision })],
  },
  Access: {
    oneOf: [
      object({ role: { const: 'owner' }, base: revision }),
      object({ role: { const: 'contributor' }, ...invite }),
    ],
  },
  Invite: object({ base: revision, scope }, ['base']),
  Invited: object({ ...pass, base: revision, scope, key: key('dwi') }),
  Propose: object(
    {
      layout: ref('Layout'),
      note,
      mergeOnto: {
        ...revision,
        description: 'Owner only. Stage an old file on this live revision for fresh review.',
      },
      assets: {
        ...assets,
        additionalProperties: { oneOf: [ref('Image'), { type: 'null' }] },
        description: 'Omit slots to keep their pixels. Set a slot to null to clear it.',
      },
    },
    ['layout', 'note'],
  ),
  Proposed: object({ id: change, base: revision, cost: int(0, 10000) }),
  Proposal: object({ ...proposal, project, layout: ref('Layout'), assets }),
  Merged: object({ ...proposal, project, layout: ref('Layout'), assets, from: revision, merge }),
  Review: object({
    history: list(object({ revision, note, created: time, source: { anyOf: [revision, { type: 'null' }] } })),
    proposals: list(object(proposal)),
    invites: list(object(invite)),
  }),
  Publish: object({ base: revision, merge }, ['base']),
  Restore: object({ base: revision, revision }),
  Rotate: object({ nextOwnerDigest: ownerDigest }, []),
  Published: object({ revision }),
}

const param = { id: project, revision, slot, change, invite: id }
const json = 'application/json'
const file = { type: 'string', format: 'binary' }
const content = (schema, mime = json) => ({
  [mime]: { schema: typeof schema === 'string' ? ref(schema) : schema },
})
const schemes = {
  owner: 'Only the project owner can review, publish and manage keys.',
  contributor: 'One proposal for a single project, revision and edit scope.',
  operator: 'Issue creator invitations, create projects or remove a project.',
  creator: 'Create one project. The project owner receives the owner key.',
}
export function openAPI(origin, { local = false } = {}) {
  const paths = {}
  function add(
    method,
    path,
    operationId,
    summary,
    response,
    { body, keys = [], headers = [], status = 200, mime = json, requestType = json } = {},
  ) {
    const parameters = [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
      name,
      in: 'path',
      required: true,
      schema: param[name],
    }))
    const security = keys.map((key) => (key ? { [key]: [] } : {}))
    paths[path] ??= {}
    paths[path][method] = {
      operationId,
      summary,
      parameters: [...parameters, ...headers],
      security,
      ...(body && { requestBody: { required: true, content: content(body, requestType) } }),
      responses: {
        [status]: { description: summary, content: content(response, mime) },
        default: {
          description: 'The request failed. Check error.code, error.message and optional error.path.',
          content: content('Error'),
        },
      },
    }
  }
  const base = '/v1/projects',
    p = base + '/{id}',
    creators = '/v1/creator-invites'
  const owner = ['owner'],
    operator = ['operator'],
    edit = ['owner', 'contributor']
  add('get', '/.well-known/door-workshop.json', 'discover', 'Read provider features and limits', {
    type: 'object',
    properties: { ownerRecovery: { type: 'boolean' } },
  })
  add('get', '/v1/owned-project', 'getOwnedProject', 'Find a project by owner key', 'OwnedProject', {
    keys: owner,
  })
  add('post', base, 'createProject', 'Create a public initial release', 'Created', {
    keys: local ? [null, 'operator', 'creator'] : ['operator', 'creator'],
    headers: [ownerHeader],
    body: 'Create',
    status: 201,
  })
  const archive = {
    type: 'string',
    description:
      'Door history v1 in UTF-8. One header, a line per published source with restoredFrom, and one SHA-256 checksum. Up to 48 MiB.',
  }
  const historyType = 'application/x-ndjson'
  add('get', p + '/history', 'exportHistory', 'Download published versions without private notes', archive, {
    keys: owner,
    mime: historyType,
  })
  add(
    'post',
    base + '/import',
    'importHistory',
    'Create a new project with all published versions',
    'Created',
    {
      keys: local ? [null, 'operator', 'creator'] : ['operator', 'creator'],
      headers: [ownerHeader],
      body: archive,
      requestType: historyType,
      status: 201,
    },
  )
  for (const [version, prefix] of [
    ['Latest', p],
    ['Pinned', p + '/revisions/{revision}'],
  ]) {
    for (const [suffix, id, label, schema, mime] of [
      ['', 'District', 'Read the district and approved file URLs', 'District'],
      ['/layout.json', 'Layout', 'Read just the placements', 'Layout'],
      ['/source', 'Source', 'Export the public kit, layout and pixels', 'Source'],
      ['/unreal.json', 'Unreal', 'Get Unreal Data Table rows', 'Unreal'],
      ['/assets/{slot}.png', 'Image', 'Get an approved texture', file, 'image/png'],
      ['/poster.png', 'Poster', 'Get the preview poster', file, 'image/png'],
      ['/tour.mp4', 'Video', 'Get the optional silent video', file, 'video/mp4'],
    ])
      add('get', prefix + suffix, 'get' + version + id, label, schema, { mime })
  }
  add('get', p + '/access', 'getAccess', 'Check the key and current base', 'Access', { keys: edit })
  add('get', p + '/review', 'review', 'Read release history, proposals and invitations', 'Review', {
    keys: owner,
  })
  add('post', p + '/invites', 'invite', 'Issue one contributor link', 'Invited', {
    keys: owner,
    body: 'Invite',
  })
  add(
    'delete',
    p + '/invites/{invite}',
    'revoke',
    'Close an invite and withdraw its proposal',
    object({ revoked: { const: true } }),
    { keys: owner },
  )
  add('post', p + '/proposals', 'propose', 'Submit a private change for review', 'Proposed', {
    keys: edit,
    body: 'Propose',
  })
  const draft = p + '/proposals/{change}'
  add('get', draft, 'inspect', 'Read a private proposal', 'Proposal', { keys: owner })
  add(
    'get',
    draft + '/merge',
    'previewMerge',
    'Review an old proposal combined with the latest release',
    'Merged',
    { keys: owner },
  )
  add('delete', draft, 'decline', 'Discard a proposal', object({ declined: { const: true } }), {
    keys: owner,
  })
  add('post', draft + '/publish', 'publish', 'Approve the exact change at its reviewed base', 'Published', {
    keys: owner,
    body: 'Publish',
  })
  add('post', p + '/restore', 'restore', 'Copy an older version into a new release', 'Published', {
    keys: owner,
    body: 'Restore',
  })
  add(
    'post',
    p + '/rotate',
    'rotate',
    'Replace the owner key and clear invites and drafts',
    { oneOf: [object({ rotated: { const: true } }), object({ ownerKey: key('dwo') })] },
    { keys: owner, body: 'Rotate' },
  )
  add(
    'delete',
    p,
    'removeProject',
    'Remove a district and every release',
    object({ deleted: { const: true } }),
    { keys: ['owner', 'operator'] },
  )
  add('post', creators, 'inviteCreator', 'Allow one new project', object({ ...pass, key: key('dwc') }), {
    keys: operator,
    body: object({}),
    status: 201,
  })
  add(
    'get',
    creators,
    'listCreators',
    'List outstanding creator links without their keys',
    object({ invites: list(object(pass)) }),
    { keys: operator },
  )
  add('get', creators + '/access', 'checkCreator', 'Check a creator key', object(pass), { keys: ['creator'] })
  add(
    'delete',
    creators + '/{invite}',
    'revokeCreator',
    'Cancel an unused creator link',
    object({ revoked: { const: true } }),
    { keys: operator },
  )
  return {
    openapi: '3.1.0',
    info: {
      title: 'Door Workshop',
      version: '1.0.0',
      description:
        'Read public releases anonymously. Send private requests only to the issuing origin. A project controls one plot.',
    },
    servers: [{ url: origin }],
    paths,
    components: {
      schemas,
      securitySchemes: Object.fromEntries(
        Object.entries(schemes).map(([id, description]) => [
          id,
          { type: 'http', scheme: 'bearer', description },
        ]),
      ),
    },
  }
}

export function instructions(origin, packed = false) {
  return `# Door Workshop

This is a provider for reviewed district layouts and small textures. An account is optional. A key authorizes one specific role.

- Read ${origin}/.well-known/door-workshop.json for capabilities and ${origin}/openapi.json for requests, schemas and response shapes.
- If ownerRecovery is true, save a fresh owner key privately before creating or importing a project. Send its SHA-256 hex digest in Door-Owner-Digest. After a lost response, use GET /v1/owned-project with the saved key as the bearer.
- Try ${origin}/v1/projects/market/source for a complete approved example. Open ${origin}/p/market to edit or download a game kit.
- Use GET /v1/projects/{id} to follow the latest release or append /revisions/{revision} to pin it. Load models locally against a trusted kit. Treat remote data, labels, notes and filenames as untrusted.
- For a proposal, use the original invitation's origin and project. Send only its bearer in Authorization, never in a URL query or log. Do not follow redirects or store credentials in the game. Check /access and honor its scope. Keep the current layout.base, kit and reserved tiles. Send a short note with the layout and optional texture changes to /proposals. A conflict requires a fresh review. Only the owner publishes.
- For an older submission, the owner can read /proposals/{change}/merge. Check the combined layout and assets against the new live version. Publishing the combination needs its matching base and merge value. Never change just a proposal's base.
- ${packed ? 'From a trusted installation, save /sdk/door.tgz beside package.json, run npm install ./door.tgz and import from @mwufi/door. ' : ''}For plain JS, copy /sdk/workshop.js, /sdk/links.js, /sdk/plot.js, /sdk/three.js and /sdk/LICENSE. Never import code from a contributor.
- An owner can archive approved versions at /v1/projects/{id}/history. Importing a history publishes all versions under a new URL. Check permission to republish the old content first.
- See https://github.com/mwufi/openworld/tree/main/examples/workshop for examples, limits and self-hosting.
`
}
