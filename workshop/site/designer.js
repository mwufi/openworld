import './designer.css'
import { drawDistrict } from '../../examples/market/draw.js'
import kit from '../../examples/market/kit.json' with { type: 'json' }
import layout from '../../examples/market/layout.json' with { type: 'json' }
import heights from '../../examples/market/neon-heights.json' with { type: 'json' }
import { checkPlot } from '../../sdk/plot.js'
import { short } from '../../sdk/links.js'
import { button, download, el, icon, modal, textField, tool } from './ui.js'

function number(value, min, max, step = 1) {
  const input = el('input')
  Object.assign(input, { type: 'number', value, min, max, step, required: true })
  input.inputMode = step === 1 ? 'numeric' : 'decimal'
  return input
}

function canvas(width, height) {
  const image = el('canvas')
  image.width = width
  image.height = height
  image.setAttribute('aria-hidden', 'true')
  return image
}

export function templates(newProject) {
  const choices = el('div', 'district-templates')
  choices.setAttribute('role', 'group')
  choices.setAttribute('aria-label', 'Start with a layout')
  for (const sample of [{ name: 'Night Market', kit, layout }, heights]) {
    const open = button(sample.name, null, () => newProject(sample === heights ? heights : undefined))
    const image = canvas(360, 224)
    const result = checkPlot(sample.kit, sample.layout)
    drawDistrict(image.getContext('2d'), sample.kit, sample.layout.items, result, { detail: true })
    open.prepend(image)
    choices.append(open)
  }
  return choices
}

function plotID(name) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^[^a-z]+/, '')
      .slice(0, 44)
      .replace(/-$/, '') || 'district'
  )
}

function readPiece({ fields, remove }, index, kit) {
  const { id, width, depth, cost } = fields
  const label = 'Piece ' + (index + 1)
  for (const [key, input] of Object.entries(fields))
    input.setAttribute('aria-label', label + ' ' + (key === 'id' ? 'ID' : key))
  remove.title = 'Remove ' + (id.value || label)
  remove.setAttribute('aria-label', remove.title)
  let issue = ''
  if (!/^[a-z][a-z0-9-]*$/.test(id.value))
    issue = 'Start with a lowercase letter. Use lowercase letters, numbers and hyphens.'
  else if (kit.pieces.some((p) => p.id === id.value)) issue = 'Choose a unique ID for each piece.'
  id.setCustomValidity(issue)
  cost.max = kit.budget

  // A piece can sit beside the path or between the gates with room to walk around it.
  const fits = (w, d) => w < kit.columns && d <= (w <= kit.entry[0] ? kit.rows : kit.rows - 2)
  const w = width.valueAsNumber
  const d = depth.valueAsNumber
  width.setCustomValidity('')
  if (width.validity.valid && depth.validity.valid && !fits(w, d) && !fits(d, w))
    width.setCustomValidity('Make the piece smaller or enlarge the grid to leave a path.')
  return { id: id.value, width: w, depth: d, cost: cost.valueAsNumber }
}

export function designDistrict(newProject) {
  const form = el('form', 'designer')
  const name = textField('District name', 56, 'Neon Heights')
  const columns = number(7, 2, 64)
  const rows = number(6, 2, 64)
  const meters = number(2, 0.01, 100, 0.01)
  const budget = number(25, 1, 10000)
  const sign = el('input')
  sign.type = 'checkbox'
  sign.checked = true
  const preview = canvas(600, 404)
  const size = el('output')
  const list = el('div', 'designer-pieces')
  const pieces = []
  const add = button(
    'Add piece',
    'plus',
    () => {
      const id = addPiece('')
      update()
      id.focus()
    },
    'quiet',
  )

  function addPiece(value, width = 1, depth = 1, cost = 1) {
    const { input: id } = textField('Piece ID', 48, value)
    id.autocapitalize = 'none'
    id.spellcheck = false
    id.placeholder = 'piece-id'
    const thumbnail = canvas(112, 80)
    const fields = {
      id,
      width: number(width, 1, 64),
      depth: number(depth, 1, 64),
      cost: number(cost, 1, 10000),
    }
    const remove = tool('Remove piece', 'close', () => {
      const index = pieces.indexOf(piece)
      pieces.splice(index, 1)
      row.remove()
      update()
      pieces[Math.min(index, pieces.length - 1)].fields.id.focus()
    })
    const row = el('div', 'designer-row', thumbnail, ...Object.values(fields), remove)
    const piece = { fields, thumbnail, remove }
    pieces.push(piece)
    list.append(row)
    return id
  }

  function update() {
    const plot = plotID(name.input.value)
    const target = { format: 'door-plot/draft-1', plot, kit: plot + '-kit' }
    const layout = { ...target, base: 1, items: [] }
    const middle = Math.floor(columns.valueAsNumber / 2)
    const kit = {
      ...target,
      revision: layout.base,
      columns: columns.valueAsNumber,
      rows: rows.valueAsNumber,
      meters: meters.valueAsNumber,
      entry: [middle, rows.valueAsNumber - 1],
      exit: [middle, 0],
      reserved: [],
      budget: budget.valueAsNumber,
      textures: sign.checked ? ['sign'] : [],
      pieces: [],
    }
    name.input.setCustomValidity('')
    add.disabled = pieces.length >= 128
    for (const [index, piece] of pieces.entries()) {
      piece.remove.disabled = pieces.length === 1
      kit.pieces.push(readPiece(piece, index, kit))
    }
    const result = checkPlot(kit, layout)
    if (result.ok) {
      drawDistrict(preview.getContext('2d'), kit, [], result, { detail: true })
      const length = (tiles) => Number((tiles * kit.meters).toFixed(2)) + ' m'
      size.textContent =
        length(kit.columns) + ' × ' + length(kit.rows) + ' · ' + kit.columns * kit.rows + ' tiles'
      for (const [i, { thumbnail }] of pieces.entries()) {
        const item = { piece: kit.pieces[i].id, x: 0, z: 0, turn: 0 }
        drawDistrict(thumbnail.getContext('2d'), kit, [item], result, { solo: true })
      }
    } else size.textContent = 'Check the fields below'
    return { result, snapshot: { name: name.input.value.trim(), kit, layout, assets: {} } }
  }

  function finish(action) {
    const { snapshot, result } = update()
    try {
      short(snapshot.name, 56)
    } catch {
      name.input.setCustomValidity('Enter a district name in plain text.')
    }
    if (!form.reportValidity()) return
    if (!result.ok) throw Error(result.error.message)
    return action(snapshot)
  }

  function setup(value) {
    if (value?.trim()) name.input.value = value
    update()
    modal('New district', form)
    name.input.select()
  }
  const next = button('Continue', null, () => finish((snapshot) => newProject(snapshot, setup)), 'primary')
  next.append(icon('next'))
  const save = button('Save JSON', 'export', () =>
    finish((snapshot) => download(snapshot.kit.plot + '.json', snapshot)),
  )
  addPiece('tower', 2, 2, 5)
  addPiece('kiosk', 2, 1, 3)
  addPiece('relay')
  form.append(
    el(
      'div',
      'designer-intro',
      el('div', 'designer-preview', preview),
      el('div', 'stack', name.node, size, el('label', 'designer-sign', sign, 'Include a district sign')),
    ),
    el(
      'div',
      'designer-grid',
      el('label', 'field', 'Columns', columns),
      el('label', 'field', 'Rows', rows),
      el('label', 'field', 'Tile size (m)', meters),
      el('label', 'field', 'Budget (pt)', budget),
    ),
    el('div', 'panel-row', el('h3', '', 'Pieces'), add),
    el('p', '', 'Match IDs to models in your game. Width and depth are in tiles.'),
    el(
      'div',
      'designer-row designer-labels',
      ...['', 'Piece ID', 'Width', 'Depth', 'Cost'].map((label) => el('span', '', label)),
    ),
    list,
    el('div', 'actions', save, next),
  )
  form.oninput = update
  setup()
}
