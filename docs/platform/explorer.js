import study from './requirements.json' with { type: 'json' }
import cloud from './cloud.json' with { type: 'json' }
import { illustration } from './market.js'

const $ = (id) => document.getElementById(id)
const make = (tag, label, className) => {
  const node = document.createElement(tag)
  if (label) node.textContent = label
  if (className) node.className = className
  return node
}
const link = (href, title) => {
  const node = make('a', title)
  node.href = href
  return node
}
const { requirements, legend, snapshot } = study
const fields = ['query', 'phase', 'owner', 'status']
const areas = ['', ...new Set(requirements.map((r) => r.area))]
let area = '',
  results = []
const buttons = new Map()
const repo = 'https://github.com/mwufi/openworld/blob/' + snapshot.door + '/'
const source = 'https://github.com/Roblox/creator-docs/blob/' + snapshot.roblox + '/content/en-us/'
function row(item) {
  const element = make('details')
  element.id = 'item-' + item.id
  const header = make('summary')
  const status = make('span', item.status, 'status ' + item.status)
  status.title = legend.status[item.status]
  header.append(make('span', item.title), status)
  const body = make('section')
  const owner = make('span', item.owner)
  owner.title = legend.owner[item.owner]
  const phase = make('span', $('phase').querySelector('[value="' + item.phase + '"]').textContent)
  phase.title = legend.phase[item.phase]
  const labels = make('div', '', 'labels')
  labels.append(make('span', item.area), owner, phase, link('#' + element.id, 'Permalink'))
  const evidence = make('div', '', 'references')
  for (const { file, from, to } of item.sources) {
    const name = file.replace('reference/engine/classes/', '').replace(/(\/index)?\.(md|yaml)$/, '')
    evidence.append(link(source + file + '#L' + from + '-L' + to, name + ' · ' + from + '–' + to + ' ↗'))
  }
  body.append(
    labels,
    make('h3', 'Roblox'),
    make('p', item.roblox),
    evidence,
    make('h3', 'Door'),
    make('p', item.requirement),
  )
  if (item.implementation.length) {
    const files = make('div', '', 'references')
    for (const file of item.implementation) files.append(link(repo + file, file + ' ↗'))
    body.append(files)
  }
  const check = make('div', '', 'check')
  check.append(make('h3', 'How to test it'), make('p', item.test))
  body.append(check)
  element.append(header, body)
  return element
}
for (const field of ['owner', 'status'])
  for (const [k, description] of Object.entries(legend[field])) {
    const op = make('option', k)
    op.title = description
    $(field).append(op)
  }
const rendered = new Map(requirements.map((item) => [item, row(item)]))
function filter() {
  const words = $('query').value.toLowerCase().trim().split(/\s+/)
  const matching = requirements.filter((item) => {
    if (fields.slice(1).some((field) => $(field).value && $(field).value !== item[field])) return false
    const searchable = [
      item.id,
      item.area,
      item.title,
      item.roblox,
      item.test,
      item.requirement,
      ...item.sources.map((s) => s.file),
    ]
      .join(' ')
      .toLowerCase()
    return words.every((term) => searchable.includes(term))
  })
  results = matching.filter((item) => !area || item.area === area)
  for (const [name, button] of buttons) {
    button.setAttribute('aria-pressed', String(name === area))
    button.lastElementChild.textContent = name
      ? matching.filter((r) => r.area === name).length
      : matching.length
  }
  $('count').textContent = results.length + ' of ' + requirements.length
  $('empty').hidden = !!results.length
  $('rows').replaceChildren(...results.map((r) => rendered.get(r)))
  $('download').disabled = !results.length
  $('reset').hidden = !area && !fields.some((key) => $(key).value)
}
function refresh() {
  filter()
  const params = new URLSearchParams()
  if (area) params.set('area', area)
  for (const id of fields) if ($(id).value) params.set(id, $(id).value)
  const hash = params.size ? '#view?' + params : '#requirements'
  try {
    history.replaceState(null, '', hash)
  } catch {}
}
function locationChanged() {
  const hash = location.hash.slice(1)
  const target = requirements.find((item) => 'item-' + item.id === hash)
  if (target) {
    area = target.area
    for (const id of fields) $(id).value = ''
    filter()
    const node = rendered.get(target)
    node.open = true
    node.scrollIntoView({ block: 'start' })
  } else if (hash.startsWith('view?')) {
    const params = new URLSearchParams(hash.slice(5))
    area = areas.includes(params.get('area')) ? params.get('area') : ''
    for (const id of fields) $(id).value = params.get(id) || ''
    filter()
    $('requirements').scrollIntoView()
  }
}
for (const name of areas) {
  const button = make('button', name || 'All areas')
  button.append(make('span'))
  button.onclick = () => {
    area = name
    refresh()
  }
  buttons.set(name, button)
  $('areas').append(button)
}
for (const id of fields) $(id).oninput = refresh
$('reset').onclick = () => {
  area = ''
  for (const id of fields) $(id).value = ''
  refresh()
}
$('download').onclick = () => {
  const file = new Blob([JSON.stringify({ ...study, requirements: results }, null, 2) + '\n'], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(file)
  const a = link(url)
  a.download = 'Door-requirements.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
const max = Math.max(...Object.values(cloud.features))
for (const [name, n] of Object.entries(cloud.features)) {
  const entry = make('div')
  const bar = make('i')
  bar.style.width = (100 * n) / max + '%'
  entry.append(make('span', name), bar, make('b', String(n)))
  $('chart').append(entry)
}
filter()
locationChanged()
window.addEventListener('hashchange', locationChanged)
illustration(document.querySelector('#market canvas'), $('route'))
