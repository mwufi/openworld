import './style.css'
import {
  $,
  el,
  p,
  button,
  link,
  tool,
  modal,
  close,
  toast,
  download,
  box,
  fileButton,
  textField,
  when,
  icon,
} from './ui.js'
import { builder, difference } from './board.js'
import { validateArt, assetRow } from './art.js'
import { api, id, url, endpoint, invitation, forgetInvite, projects, remember, projectKey } from './client.js'
import { creatorPass, clearPass, checkReplacement, replaceOwnerKey } from './client.js'
import { createProject, recoverCreation, pendingHere, pendingProjects } from './client.js'
import { checkPlot, unrealRows } from '../../sdk/plot.js'
import { short } from '../../sdk/links.js'
import { isMarket } from '../../examples/market/draw.js'
import { plan } from '../../examples/market/plan.js'
import { designDistrict, templates } from './designer.js'
import { openLayouts, saveLayout } from './layouts.js'
import { exportGame } from './export.js'
import { playtest } from './playtest.js'

const inline = $('snapshot')
let offlineStudio
let scene, config, role, token, board, access, roleNotice, pass
let tab = 'Build',
  selected,
  review,
  watch,
  leaving = false
const own = (path) => api(endpoint + path, token)
const send = (path, data) => api(endpoint + path, token, data)
const del = (path) => api(endpoint + path, token, undefined, true)
const source = () => api(endpoint + '/source')
const owner = () => role === 'owner'
const local = () => config?.local
const canCreate = () => local() || !!pass
const play = () => (config?.game && plan(scene.kit).live ? config.game + '/p/' + id + '/' : null)
const editURL = (id) => '/p/' + id
const canEdit = () => ['sample', 'owner', 'invited', 'offline'].includes(role)
const tabs = ['Build', 'Review', 'History']
const guide = 'https://github.com/mwufi/openworld/tree/main/workshop'
const editAssets = (data) =>
  Object.fromEntries((scene.kit.textures || []).map((key) => [key, data.assets[key] ?? null]))
const label = (text) => el('h3', 'label', text)
const actions = (...kids) => el('div', 'actions', ...kids)
const draftKey = () => 'door.workshop.draft.' + id + '.' + (role === 'invited' ? access.id : role)
function clearDraft() {
  try {
    sessionStorage.removeItem(draftKey())
  } catch {}
}
function edited() {
  leaving = false
  if (!inline && canEdit()) {
    if (!board.dirty) clearDraft()
    else {
      try {
        sessionStorage.setItem(draftKey(), JSON.stringify(board.draft))
      } catch {
        clearDraft()
      }
    }
  }
  update()
}
function exportDraft(data = board.draft, note = '') {
  const { layout } = data
  const kit = { ...scene.kit, revision: layout.base }
  check(data, kit)
  if (scene.id === 'market') {
    download('district-draft-v' + layout.base + '.json', {
      name: scene.name,
      kit,
      layout,
      assets: data.assets,
    })
    return
  }
  // Keep the original base and explicit texture removals for a later merge.
  const proposal = {
    protocol: 'door-proposal/1',
    id: scene.id,
    layout,
    assets: editAssets(data),
    note: note || 'Draft from version ' + layout.base,
  }
  const file = new Blob([JSON.stringify(proposal) + '\n'], { type: 'application/json' })
  download('proposal-' + scene.id + '-v' + layout.base + '.json', file)
  toast(
    owner()
      ? 'Saved locally. Choose Review → Import proposal to review this draft.'
      : 'Saved locally. Share this file privately with the owner for review.',
  )
}
function recoverDraft() {
  if (inline || !canEdit()) return
  let data
  try {
    data = JSON.parse(sessionStorage.getItem(draftKey()))
    if (!data) return
    check(data, { ...scene.kit, revision: data.layout.base })
  } catch {
    clearDraft()
    return
  }
  if (data.layout.base === scene.revision) {
    board.replace(data)
    toast('Restored your unsent edits in this tab.')
    return
  }
  modal(
    'A newer version is live',
    p(
      'Your edits were based on version ' +
        data.layout.base +
        (owner()
          ? '. Save the file, then choose Review → Import proposal to combine it with the live version.'
          : '. Save a copy before starting on the current version.'),
    ),
    button(
      'Save earlier draft',
      'export',
      () => {
        exportDraft(data)
        clearDraft()
        close()
      },
      'primary',
    ),
    button(
      'Discard earlier draft',
      null,
      () => {
        clearDraft()
        close()
      },
      'quiet danger',
    ),
  )
}
function scopeName(scope) {
  if (scope === 'layout') return 'Layout only'
  if (scope === 'texture:sign') return 'District sign only'
  if (scope?.startsWith('texture:')) return 'Artwork only · ' + scope.slice(8)
  return scene.kit.textures?.length ? 'Layout and artwork' : 'Layout'
}

function check(data, kit = scene.kit) {
  const result = checkPlot(kit, data.layout)
  if (!result.ok) throw Error(result.error.message)
  validateArt(kit, data.assets)
  return result
}

async function init() {
  const needsBackup = location.hash === '#backup'
  let recovered = false
  if (inline) {
    scene = JSON.parse(inline.textContent)
    if (scene.id === 'market') offlineStudio = scene
    role = 'offline'
  } else {
    const pending = pendingHere()
    pass = creatorPass()
    const invite = invitation()
    if (pending) {
      const project = await recoverCreation(pending).catch(() => null)
      if (project) {
        clearPass()
        return ownProject(project, pending.name, true)
      }
    }
    ;[config, scene] = await Promise.all([api('/settings.json'), source()])
    if (pass) {
      try {
        const { expires } = await api('/v1/creator-invites/access', pass)
        if (id === 'market')
          roleNotice =
            'You can make one project before ' +
            when(expires) +
            '. Edit this example or start a new district in My projects.'
      } catch (err) {
        if (err.status !== 403) throw err
        clearPass()
        pass = null
        roleNotice = err.message
      }
    }
    if (pending || (!pass && id === 'market' && pendingProjects().length))
      roleNotice = 'Open My projects to check whether Workshop saved your project.'
    role = id === 'market' && canCreate() ? 'sample' : 'visitor'
    const saved = projects()[id]
    token = invite || saved?.ownerKey
    if (token) {
      try {
        access = !invite && (await checkReplacement(saved?.pendingOwnerKey))
        if (access) {
          token = saved.pendingOwnerKey
          recovered = true
        } else access = await own('/access')
        role = access.role === 'owner' ? 'owner' : access.used ? 'sent' : 'invited'
      } catch (error) {
        if (error.status !== 403 && error.status !== 409) throw error
        if (invite) forgetInvite()
        roleNotice = 'This key has expired or the district has changed. Ask the owner for a new invite.'
        token = null
      }
    }
    if (owner()) await refreshReview()
  }
  check(scene, scene.kit)
  render()
  recoverDraft()
  if (owner()) {
    if (needsBackup || recovered) offerBackup(recovered)
    clearInterval(watch)
    watch = setInterval(() => {
      if (!document.hidden && !$('modal').open && !selected) refreshReview(true).catch(() => {})
    }, 12000)
    window.onfocus = () => {
      if (!selected && owner()) refreshReview(true).catch(() => {})
    }
  }
}
function render(submitted) {
  document.title = scene.name + ' · Door Workshop'
  $('notice').hidden = true
  $('editor').hidden = false
  $('name').textContent = scene.name
  $('description').textContent =
    roleNotice ||
    {
      sample: 'Try an edit, then save your own copy to invite a friend.',
      owner: 'Build here, then review your changes before publishing.',
      invited: scopeName(access?.scope) + '. You can send one proposal for the owner to review.',
      sent: 'Your proposal is with the owner. The board shows the live district.',
      visitor: 'You’re looking at the published district.',
      offline: offlineStudio
        ? 'Choose a layout, build your district and save it here. Play in 3D lets you save a game.'
        : 'Edit the district and send your proposal file back to the owner.',
    }[role]
  const nav = $('nav')
  if (offlineStudio)
    nav.replaceChildren(
      button(
        'Layouts',
        'projects',
        () =>
          openLayouts({
            original: offlineStudio,
            check,
            unsaved: board.dirty && !leaving,
            save: submit,
            load: (data) => {
              scene = data
              leaving = false
              render()
            },
          }),
        'quiet',
      ),
    )
  else if (inline) nav.replaceChildren(el('span', 'offline', icon('file'), 'Offline editor'))
  else {
    const list = button('My projects', 'projects', openProjects, 'quiet')
    const integrate = button('Use in a game', 'code', connect, 'quiet')
    nav.replaceChildren(list, integrate)
    if (owner()) nav.append(tool('Project settings', 'dots', settings))
  }
  $('foot').replaceChildren(
    el(
      'span',
      '',
      icon('lock'),
      role === 'offline'
        ? 'Works offline. Nothing leaves this device.'
        : role === 'owner'
          ? 'Draft edits stay here until you send them for review.'
          : role === 'invited'
            ? 'One district · One proposal · Expires ' + when(access.expires)
            : role === 'sample'
              ? 'Your edits stay on this device until you save a copy.'
              : 'Published layout · Version ' + scene.revision,
    ),
  )
  if (!inline) $('foot').append(link('Workshop guide', guide, 'out', 'quiet'))
  board?.stop()
  board = builder(scene, edited, role === 'invited' ? access.scope : undefined)
  $('try').replaceChildren()
  $('try').append(
    button(
      role === 'sent' ? 'Live in 3D' : 'Play in 3D',
      'play',
      () => {
        const view = board.displayed
        let mode = inline ? 'version' : 'live'
        if (view === selected?.snapshot)
          mode = selected.draft ? (selected.draft.merge ? 'combined' : 'proposal') : 'version'
        else if (view !== scene && board.dirty) mode = 'draft'
        board.stop()
        return playtest(scene, view, mode)
      },
      'test try',
    ),
  )
  tab = 'Build'
  selected = null
  update(submitted)
}
function update(submitted) {
  const isDirty = board.dirty && canEdit()
  const badge = $('badge')
  badge.textContent =
    role === 'offline'
      ? offlineStudio
        ? 'Offline'
        : 'v' + scene.revision
      : role === 'sample'
        ? 'Example'
        : role === 'invited'
          ? 'Invited'
          : role === 'sent'
            ? 'Sent'
            : isDirty
              ? 'Draft'
              : 'Live · v' + scene.revision
  badge.className = isDirty ? 'draft' : role
  const primary = $('primary')
  primary.replaceChildren()
  const launch = play()
  if (launch) primary.append(link('Play live', launch, 'play'))
  // Only this page keeps the submitted layout and artwork. Reloading clears them.
  if (role === 'sent' && submitted)
    primary.append(
      button(
        'Play my proposal',
        'play',
        () => {
          board.stop()
          return playtest(scene, submitted, 'proposal')
        },
        'primary',
      ),
    )
  if (role === 'sample' || (role === 'visitor' && canCreate()))
    primary.append(button('Make a copy', 'copy', () => newProject({ ...scene, ...board.draft }), 'primary'))
  if (owner()) primary.append(button('Share & invite', 'user', share, 'primary'))
  if (role === 'offline' || role === 'invited') {
    const title = role === 'invited' ? 'Send proposal' : offlineStudio ? 'Save layout' : 'Save proposal'
    const b = button(title, role === 'invited' ? 'out' : 'export', submit, 'primary')
    b.disabled = !isDirty && !offlineStudio
    primary.append(b)
  }
  $('tabs').replaceChildren()
  const panel = $('panel')
  panel.replaceChildren()
  if (owner()) {
    for (const name of tabs) {
      const b = button(name, null, async () => {
        if (name !== 'Build') await refreshReview()
        setTab(name)
      })
      b.setAttribute('aria-pressed', String(name === tab))
      if (name === 'Review' && review?.proposals.length)
        b.append(el('span', 'count', review.proposals.length))
      $('tabs').append(b)
    }
    if (tab !== 'Build') return reviewPanel(panel)
  }
  if (canEdit()) {
    board.palette(panel)
    if (role === 'invited' && isDirty) panel.append(button('Download draft', 'export', () => exportDraft()))
    if (owner() && isDirty) {
      panel.append(
        button('Check my edits', 'check', submit, 'primary'),
        button('Download draft', 'export', () => exportDraft()),
        button('Discard edits', null, () => confirmDiscard(), 'quiet'),
      )
    }
  } else {
    board.show(scene)
    panel.append(
      el('h2', '', role === 'sent' ? 'Proposal sent' : 'District files'),
      p(
        role === 'sent' && submitted
          ? 'To keep a copy, choose Play my proposal and Save HTML before you reload or leave this page.'
          : 'Get the approved layout or take a copy with you.',
      ),
    )
    for (const slot of scene.kit.textures || []) panel.append(assetRow(slot, scene.assets[slot]))
    if (!inline)
      panel.append(
        movie(),
        button('Get layout', 'export', () => download('district.json', scene)),
      )
  }
}
function setTab(name, item) {
  selected = item
  tab = name
  board.show(name === 'Build' ? undefined : item?.snapshot || scene)
  update()
}
function confirmDiscard() {
  modal(
    'Discard your edits?',
    p(
      'This brings the editor back to version ' +
        scene.revision +
        '. Your published district stays the same.',
    ),
    button(
      'Discard edits',
      null,
      () => {
        board.reset()
        close()
      },
      'danger',
    ),
    button('Keep editing', null, close),
  )
}
function leave(path) {
  leaving = true
  location.assign(path)
}
function newProject(snapshot, back) {
  const { input, node } = textField('Project name', 56, snapshot?.name || 'Night Market')
  const create = button(
    'Create project',
    'plus',
    async () => {
      if (!input.reportValidity()) return
      const data = { name: input.value.trim() }
      if (snapshot) {
        check(snapshot, snapshot.kit)
        Object.assign(data, { kit: snapshot.kit, layout: snapshot.layout, assets: snapshot.assets })
      }
      const project = await createProject(data.name, pass, data)
      if (role === 'sample' && snapshot?.layout === board.draft.layout) clearDraft()
      clearPass()
      pass = null
      await ownProject(project, data.name, !local() || project.needsBackup)
    },
    'primary',
  )
  modal(
    'Create a project',
    p(
      (pass ? 'This uses your one-project invite. ' : '') +
        'Anyone with the link can see the first version. You’ll control future edits.',
    ),
    node,
    create,
    ...(back ? [button('Back to setup', null, () => back(input.value), 'quiet')] : []),
  )
  input.select()
}
async function ownProject({ id, ownerKey, temporaryId }, name, needsBackup = false) {
  try {
    remember(id, ownerKey, name, temporaryId)
  } catch {
    modal(
      'Save your owner key',
      p('This browser blocked storage. Save the key now so you can open this project in My projects.'),
      button('Save owner key', 'export', () => backup(id, ownerKey), 'primary'),
    )
    return
  }
  leave(editURL(id) + (needsBackup ? '#backup' : ''))
}
function backup(id, ownerKey) {
  download('door-owner-' + id + '.json', { url: location.origin + '/v1/projects/' + id, ownerKey })
}
function offerBackup(replaced) {
  let saved = true
  if (replaced) {
    try {
      remember(id, token, scene.name)
    } catch {
      saved = false
    }
  }
  modal(
    'Save your owner key',
    p(
      !saved
        ? 'Your key changed, but this browser couldn’t update its copy. Download the new key now.'
        : replaced
          ? 'Your previous key no longer works. Save the new file somewhere private.'
          : 'Your project is live. Save this file somewhere private. You’ll need it to manage the district on another device or after clearing browser data.',
    ),
    p('Anyone with the file can publish or delete this project. Use Share & invite for collaborators.'),
    button(
      'Download owner key',
      'export',
      () => {
        backup(id, token)
        close()
      },
      'primary',
    ),
    ...(saved ? [button('Later in project settings', null, close, 'quiet')] : []),
  )
}
async function importHistory(file) {
  let name, count, head
  try {
    const header = JSON.parse((await file.slice(0, 384 * 1024).text()).split('\n')[0])
    if (
      header.protocol !== 'door-history/1' ||
      !Number.isSafeInteger(header.first) ||
      !Number.isSafeInteger(header.head) ||
      header.head < header.first ||
      header.head - header.first >= 128
    )
      throw Error()
    name = short(header.name, 56)
    head = header.head
    count = head - header.first + 1
  } catch {
    throw Error('Choose a history file downloaded from a project’s History tab.')
  }
  modal(
    'Import “' + name + '”?',
    p(
      'Workshop will check ' +
        count +
        (count === 1 ? ' release' : ' releases') +
        ' and create a new project with version ' +
        head +
        ' live.' +
        (pass ? ' This uses your one-project invite.' : ''),
    ),
    el(
      'p',
      'callout',
      'Every version will be public, including old artwork. Import only your own files or work you have permission to share.',
    ),
    p('You’ll get a new link and owner key. Your original project stays as it is.'),
    button(
      'Publish a copy',
      'plus',
      async () => {
        const project = await createProject(name, pass, file)
        clearPass()
        pass = null
        await ownProject(project, name, true)
      },
      'primary',
    ),
    button('Cancel', null, openProjects, 'quiet'),
  )
}
async function checkCreation(item) {
  try {
    const project = await recoverCreation(item)
    if (pendingHere()?.temporaryId === item.temporaryId) clearPass()
    await ownProject(project, item.name, true)
  } catch (error) {
    if (error.status !== 403) throw Error('Reconnect and check again. Keep your browser data.')
    modal(
      'Project not found yet',
      p('Workshop may still be saving “' + item.name + '”. Wait a moment and check again.'),
      button('Check again', 'time', () => checkCreation(item), 'primary'),
      p('Only forget this key if the project was never saved. Without it, you could lose access.'),
      button(
        'Forget pending key',
        null,
        () => {
          remember(item.temporaryId, null)
          openProjects()
        },
        'quiet danger',
      ),
    )
  }
}
function openProjects() {
  const list = el('div', 'stack')
  for (const item of pendingProjects())
    list.append(button('Check for “' + item.name + '”', 'time', () => checkCreation(item)))
  for (const [id, data] of Object.entries(projects())) {
    if (!/^[\w-]{16}$/.test(id)) continue
    list.append(button(data.name, 'blocks', () => location.assign(editURL(id))))
  }
  modal(
    'My projects',
    p('Owner keys saved in this browser let you manage these projects.'),
    list,
    ...(canCreate()
      ? [
          button('New district', 'plus', () => designDistrict(newProject), 'primary'),
          templates(newProject),
          fileButton('Import a district', async (file) => {
            const data = JSON.parse(await file.text())
            check(data, data.kit)
            newProject(data)
          }),
          fileButton(
            'Import history',
            importHistory,
            '.ndjson,application/x-ndjson',
            'time',
            48 * 1024 * 1024,
          ),
        ]
      : []),
    fileButton(
      'Open with an owner key',
      async (file) => {
        const data = JSON.parse(await file.text())
        const { url, id } = projectKey(data)
        const info = await api(url.pathname + '/access', data.ownerKey)
        if (info.role !== 'owner') throw Error('Use an owner key.')
        const title = (await api(url.pathname)).name
        forgetInvite()
        await ownProject({ id, ownerKey: data.ownerKey }, title)
      },
      undefined,
      'lock',
    ),
    id === 'market'
      ? link('Download offline editor', '/p/market/builder.html', 'export', 'quiet')
      : button('Browse the example', 'globe', () => location.assign('/'), 'quiet'),
  )
}
function movie() {
  return link('See poster', url + '/poster.png', 'picture')
}
function siteExport() {
  if (!config.exportGame) return []
  if (!plan(scene.kit).live)
    return [
      p(
        'Use Play in 3D for this layout. For a site with two walk-through doors, start on the last row and exit on the first row.',
      ),
    ]
  return [button('Export playable site', 'globe', () => exportGame(scene, endpoint, config.video))]
}
function connect() {
  const version = url + '/revisions/' + scene.revision
  const kit = el('a', 'primary', icon('export'), 'Download game kit')
  kit.href = editURL(id) + '/starter/' + scene.revision + '.zip'
  kit.download = ''
  const sdk = el('a', '', icon('export'), 'Download SDK')
  sdk.href = '/sdk/door.tgz'
  sdk.download = 'door.tgz'
  const tabs = el('div', 'chooser')
  const panel = el('div', 'stack')
  const agency = isMarket(scene.kit)
    ? 'Ready-made shops, trees and lamps are included.'
    : 'The kit draws blocks at your chosen scale until you add your own models.'
  const choose = (i) => {
    Array.from(tabs.children).forEach((b, n) => b.setAttribute('aria-pressed', String(n === i)))
    if (i === 0)
      panel.replaceChildren(
        p('Copy the door folder into your Three.js project. Add these lines when you set up the scene.'),
        el(
          'pre',
          '',
          "import { createDistrict } from './door/three.js'\n\nscene.add(await createDistrict())",
        ),
        p(agency + ' Add your own floor, lighting and collision.'),
        p(
          'The game checks for approved edits on startup. If Workshop is offline, it uses version ' +
            scene.revision +
            '.',
        ),
      )
    if (i === 1)
      panel.replaceChildren(
        p(
          'Import Unreal.json as a Data Table. Map each piece to an Actor in your project. Positions use centimeters.',
        ),
        el('pre', '', 'Name (row key) · Piece (Name)\nX, Y, Z and Yaw (numbers)'),
        button('Download Unreal rows', 'export', () =>
          download('Unreal.json', unrealRows(check(scene).placements)),
        ),
        p('This snapshot stays on version ' + scene.revision + ' until you import a newer one.'),
      )
    if (i === 2)
      panel.replaceChildren(
        p(
          'Already have a game? The JavaScript SDK includes TypeScript definitions. Save it beside package.json.',
        ),
        actions(sdk, link('SDK guide', 'https://github.com/mwufi/openworld/tree/main/sdk')),
        el('pre', '', 'npm install ./door.tgz'),
        p(
          'Use the public project URL to load the latest release. The pinned URL always returns this version.',
        ),
        label('Project URL'),
        box('Project URL', url),
        label('Version ' + scene.revision),
        box('Pinned URL', version),
        actions(
          button('Get kit rules', 'export', () => download('kit.json', scene.kit)),
          button('Full snapshot', 'export', () => download('district.json', scene)),
        ),
        actions(
          movie(),
          ...(scene.kit.columns * scene.kit.rows <= 256 && config.video
            ? [link('Watch video', url + '/tour.mp4', 'play')]
            : []),
        ),
      )
    if (i !== 1 && local())
      panel.append(
        el(
          'p',
          'callout',
          'Localhost works on this computer. The kit includes an offline copy you can share.',
        ),
      )
  }
  ;['Three.js', 'Unreal', 'Web & API'].forEach((name, i) => tabs.append(button(name, null, () => choose(i))))
  choose(0)
  modal(
    'Use in a game',
    p('Get the approved version ' + scene.revision + ' with an offline 3D preview, source and setup guide.'),
    ...(board.dirty
      ? [el('p', 'callout', 'Your edits are still a draft. Publish or save a copy to include them.')]
      : []),
    kit,
    ...siteExport(),
    tabs,
    panel,
    link('Integration guide', 'https://github.com/mwufi/openworld/tree/main/examples/market', 'out', 'quiet'),
  )
}

addEventListener('beforeunload', (event) => {
  if (board?.dirty && !leaving && canEdit()) {
    event.preventDefault()
    event.returnValue = true
  }
})

init().catch((err) => {
  $('notice').hidden = false
  $('notice').replaceChildren(
    p(err.message),
    button('Try again', null, () => location.reload()),
    ...(!inline ? [button('Open sample', 'blocks', () => leave('/'))] : []),
  )
})

function submit() {
  const draft = board.draft
  check(draft)
  if (offlineStudio) {
    saveLayout(scene, draft)
    leaving = true
    toast('Saved. Open it from Layouts or import the file in Workshop.')
    return
  }
  const { input, node } = textField('What did you change?', 100)
  input.placeholder = access?.scope?.startsWith('texture:')
    ? 'Painted a new sign'
    : isMarket(scene.kit)
      ? 'Moved a tree beside the tea shop'
      : 'Moved a piece near the entrance'
  const data = { layout: draft.layout, assets: editAssets(draft) }
  const share = button(
    inline ? 'Save file' : owner() ? 'Open review' : 'Send to owner',
    inline ? 'export' : 'check',
    async () => {
      if (!input.reportValidity()) return
      const body = { ...data, note: input.value.trim() }
      if (!body.note) throw Error('Describe your changes first.')
      if (inline) {
        exportDraft(draft, body.note)
        leaving = true
        close()
        return
      }
      const created = await send('/proposals', body)
      clearDraft()
      close()
      if (owner()) {
        board.reset()
        await refreshReview()
        await inspect(created.id)
      } else {
        role = 'sent'
        forgetInvite()
        render(draft)
        toast('Proposal sent for review.')
      }
    },
    'primary',
  )
  modal(
    inline ? 'Save a proposal' : owner() ? 'Review your edits' : 'Send a proposal',
    p(
      inline
        ? 'Send the JSON file to the owner to review.'
        : owner()
          ? 'Check your draft alongside the live version before publishing.'
          : 'You can send one proposal. If your invite has closed, save the file and share it privately with the owner.',
    ),
    node,
    share,
    ...(role === 'invited'
      ? [
          button('Save proposal file', 'export', () => {
            exportDraft(draft, input.value.trim())
            close()
          }),
        ]
      : []),
  )
  input.focus()
}
async function refreshReview(quiet = false) {
  const next = await own('/review')
  if (quiet && JSON.stringify(next) === JSON.stringify(review)) return
  review = next
  if (quiet && board && !selected && owner()) {
    if (review.history[0].revision !== scene.revision)
      toast('A newer version is available. Reload to see it.')
    update()
  }
}
async function inspect(change, combined = false) {
  const draft = await own('/proposals/' + change + (combined ? '/merge' : ''))
  if (combined && draft.base !== scene.revision)
    throw Error('A newer version is live. Reload before reviewing.')
  check(draft, { ...scene.kit, revision: draft.base })
  setTab('Review', { draft, snapshot: draft })
}
async function version(row) {
  const snapshot = await api(endpoint + '/revisions/' + row.revision + '/source')
  check(snapshot, snapshot.kit)
  setTab('History', { row, snapshot })
}
async function afterChange(message) {
  close()
  scene = await source()
  await refreshReview()
  render()
  toast(message)
}
function reviewPanel(panel) {
  const live = review.history[0]?.revision
  if (scene.revision !== live) {
    panel.append(
      p('This project changed. Reload to review version ' + live + '.'),
      ...(board.dirty ? [button('Save my draft', 'export', () => exportDraft(), 'primary')] : []),
      button('Reload', null, () => location.reload()),
    )
    return
  }
  if (selected) {
    const { draft, row, snapshot } = selected
    const title = draft ? (draft.merge ? 'Combined edits' : 'Proposal') : 'Version ' + row.revision
    const label = draft ? (draft.merge ? 'Combined' : 'Proposed') : 'v' + row.revision
    const before = button('Live v' + scene.revision, null, () => compare(false))
    const after = button(label, null, () => compare(true))
    const compare = (next) => {
      before.setAttribute('aria-pressed', String(!next))
      after.setAttribute('aria-pressed', String(next))
      board.show(next ? snapshot : scene)
      $('view').replaceChildren(el('div', 'toggle', before, after))
      panel.querySelectorAll('.asset').forEach((b) => b.remove())
      for (const slot of change.art) {
        stats.after(assetRow(slot, (next ? snapshot : scene).assets[slot]))
      }
    }
    const change = difference(scene, snapshot)
    const stats = el(
      'div',
      'stats',
      p('Pieces added', el('b', '', change.plus)),
      p('Pieces removed', el('b', '', change.minus)),
      p('Textures changed', el('b', '', change.art.length)),
    )
    panel.append(
      el(
        'div',
        'panel-row',
        el('h2', '', title),
        tool('Back to list', 'close', () => setTab(tab)),
      ),
      el('h3', 'note', (draft || row).note),
      p(when((draft || row).created)),
      stats,
    )
    compare(true)
    if (board.dirty && (draft || row.revision !== scene.revision)) {
      panel.append(
        p('You have unsent edits. Review or discard them in Build before changing the live version.'),
        button('Back to my edits', null, () => setTab('Build'), 'primary'),
        button('Save my draft', 'export', () => exportDraft()),
      )
      return
    }
    if (draft) {
      if (draft.base !== scene.revision)
        panel.append(
          p(
            'This was made on version ' +
              draft.base +
              '. Check whether it works with the current version before publishing.',
          ),
          button('Combine with v' + scene.revision, 'blocks', () => inspect(draft.id, true), 'primary'),
        )
      else {
        if (draft.merge)
          panel.append(
            p(
              'Review the edit from version ' +
                draft.from +
                ' together with version ' +
                draft.base +
                '. Try Play in 3D before publishing.',
            ),
            button('View original proposal', 'undo', () => inspect(draft.id), 'quiet'),
          )
        panel.append(
          p('Publishing updates the public layout and closes all current invites.'),
          button(
            'Publish version ' + (scene.revision + 1),
            'check',
            async () => {
              await send('/proposals/' + draft.id + '/publish', { base: scene.revision, merge: draft.merge })
              await afterChange('Version ' + (scene.revision + 1) + ' is live.')
            },
            'primary',
          ),
        )
      }
      panel.append(
        button(
          'Decline',
          null,
          () =>
            modal(
              'Decline proposal?',
              p('This removes the private draft. The live district won’t change.'),
              button(
                'Decline proposal',
                null,
                async () => {
                  await del('/proposals/' + draft.id)
                  await refreshReview()
                  close()
                  setTab('Review')
                },
                'danger',
              ),
              button('Keep proposal', null, close),
            ),
          'quiet danger',
        ),
      )
    } else if (row.revision !== scene.revision) {
      panel.append(
        button(
          'Restore version ' + row.revision,
          'time',
          () => {
            modal(
              'Restore version ' + row.revision + '?',
              p(
                'Publish its layout and artwork as version ' +
                  (scene.revision + 1) +
                  '. All existing versions stay available. Current invites will close.',
              ),
              button(
                'Confirm restore',
                'time',
                async () => {
                  await send('/restore', { base: scene.revision, revision: row.revision })
                  await afterChange('Version ' + row.revision + ' restored.')
                },
                'primary',
              ),
              button('Cancel', null, close),
            )
          },
          'primary',
        ),
      )
    }
    return
  }
  if (tab === 'Review') {
    panel.append(el('h2', '', 'Proposals'))
    if (!review.proposals.length)
      panel.append(p('No proposals yet. Invite a builder or open a proposal they sent you.'))
    for (const item of review.proposals) {
      const b = button('', null, () => inspect(item.id), 'entry')
      b.append(
        el(
          'span',
          '',
          el('strong', '', item.note),
          el(
            'small',
            '',
            (item.invite ? 'Invited · ' + scopeName(item.scope) : 'Owner or file') + ' · v' + item.base,
          ),
        ),
        icon('next'),
      )
      panel.append(b)
    }
    panel.append(
      fileButton('Import proposal', async (file) => {
        const { protocol, id: target, layout, assets, note } = JSON.parse(await file.text())
        if (protocol !== 'door-proposal/1' || target !== id)
          throw Error('Choose a proposal for this district.')
        const older = Number.isSafeInteger(layout?.base) && layout.base < scene.revision
        const result = await send('/proposals', {
          layout,
          assets,
          note,
          ...(older ? { mergeOnto: scene.revision } : {}),
        })
        await refreshReview()
        await inspect(result.id)
        if (older) toast('Combined this file with version ' + scene.revision + '. Review the new proposal.')
      }),
      button(
        'Refresh',
        'rotate',
        async () => {
          await refreshReview()
          setTab('Review')
        },
        'quiet',
      ),
    )
  } else {
    panel.append(
      el('h2', '', 'Version history'),
      p('Select an older version to compare or restore it.'),
      button('Download history', 'export', async () => {
        download('Door-' + id + '.ndjson', await own('/history'))
      }),
      p(
        'Includes all published layouts and art. Keys, private notes and drafts stay here. Use My projects to import it elsewhere.',
      ),
    )
    for (const item of review.history) {
      const b = button('', null, () => version(item), 'entry')
      b.append(
        el('span', 'version', 'v' + item.revision),
        el('span', '', el('strong', '', item.note), el('small', '', when(item.created))),
        item.revision === scene.revision ? el('em', '', 'Live') : icon('next'),
      )
      panel.append(b)
    }
  }
}

async function share(initial) {
  await refreshReview()
  const inviteArea = el('div', 'stack')
  const scope = el('select')
  const slots = scene.kit.textures || []
  for (const value of slots.length
    ? ['district', 'layout', ...slots.map((s) => 'texture:' + s)]
    : ['layout']) {
    scope.append(new Option(scopeName(value), value))
  }
  if (slots.length) inviteArea.append(el('label', 'field', 'What can they change?', scope))
  const builder = el('a', '', icon('export'), 'Download offline editor')
  builder.href = editURL(id) + '/builder.html'
  builder.download = ''
  const create = button(
    'Create invite link',
    'user',
    async () => {
      const result = await send('/invites', { base: scene.revision, scope: scope.value })
      inviteArea.replaceChildren(
        label(scopeName(result.scope)),
        box('Contributor invite', location.origin + editURL(id) + '#invite=' + result.key),
        p('Copy it now. This private link won’t be shown again.'),
      )
      await refreshReview()
      showKeys()
    },
    'primary',
  )
  const active = el('div', 'stack')
  function showKeys() {
    active.replaceChildren()
    const unused = review.invites.filter((row) => !row.used)
    if (unused.length) active.append(label('Active invites'))
    for (const row of unused) {
      const revoke = button(
        'Revoke',
        null,
        async () => {
          await del('/invites/' + row.id)
          await share(1)
        },
        'quiet danger',
      )
      active.append(
        el('div', 'panel-row', p(scopeName(row.scope), el('br'), 'Expires ' + when(row.expires)), revoke),
      )
    }
  }
  showKeys()
  inviteArea.append(create)
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  builder.className = 'primary'
  const panels = [
    el(
      'div',
      'stack',
      label('Build on another device'),
      p('Send this file to a friend. They can open it in a browser, edit the district and save a proposal.'),
      builder,
      p('When they send it back, open Review → Import proposal. Only you can publish.'),
    ),
    el(
      'div',
      'stack',
      label('Invite a builder'),
      ...(loopback
        ? [
            el(
              'p',
              'callout',
              'This link works only on this computer. Use Offline file for a friend on another device.',
            ),
          ]
        : []),
      p(
        'One private link lets a person or agent propose one change to version ' +
          scene.revision +
          '. It expires in 24 hours.',
      ),
      inviteArea,
      active,
    ),
    el(
      'div',
      'stack',
      label('Share the live version'),
      p('Anyone with this link can open the published district. It includes no editing permissions.'),
      ...(loopback ? [el('p', 'callout', 'Local links work on this computer only.')] : []),
      box('Public game link', play() || location.origin + editURL(id)),
      ...siteExport(),
    ),
  ]
  const tabs = el('div', 'chooser')
  const choose = (i) => {
    panels.forEach((node, n) => {
      node.hidden = n !== i
      tabs.children[n].setAttribute('aria-pressed', String(n === i))
    })
  }
  for (const [i, title] of ['Offline file', 'Invite link', 'Play link'].entries()) {
    tabs.append(button(title, null, () => choose(i)))
  }
  choose(Number.isInteger(initial) ? initial : loopback ? 0 : 1)
  modal(
    'Share & invite',
    ...(board.dirty
      ? [
          el(
            'p',
            'callout',
            'These options share the live version. Your edits stay private until you publish.',
          ),
        ]
      : []),
    tabs,
    ...panels,
  )
}
function settings() {
  const save = button('Download owner key', 'export', () => backup(id, token), 'primary')
  const rotate = button('Replace owner key', 'lock', () =>
    modal(
      'Replace this key?',
      p(
        'The previous key and all invites will stop working. Pending proposals will be deleted. Published versions stay available.',
      ),
      button(
        'Replace key',
        null,
        async () => {
          token = await replaceOwnerKey(token)
          offerBackup(true)
          review = { ...review, invites: [], proposals: [] }
          setTab('Build')
        },
        'danger',
      ),
      button('Cancel', null, close),
    ),
  )
  const remove = button(
    'Delete project',
    null,
    () => {
      const { input, node } = textField('Type the project name to confirm', 56)
      modal(
        'Delete ' + scene.name + '?',
        p(
          'All versions, artwork, invites and drafts will be removed from this service. Already downloaded copies may still exist.',
        ),
        node,
        button(
          'Permanently delete',
          null,
          async () => {
            if (input.value !== scene.name) throw Error('Enter the full project name.')
            await del('')
            clearDraft()
            remember(id, null)
            leave('/')
          },
          'danger',
        ),
        button('Cancel', null, close),
      )
    },
    'quiet danger',
  )
  modal(
    'Project settings',
    p(
      'This browser holds your owner key. Back it up before clearing browser data. Anyone with the file can publish or delete this project.',
    ),
    save,
    rotate,
    button('Export published district', 'export', () => download('district.json', scene)),
    remove,
  )
}
