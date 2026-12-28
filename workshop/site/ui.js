export const $ = (id) => document.getElementById(id)
const paths = {
  play: 'M6 4.5q0-1 1.1-.4l12 7.3q1 .6 0 1.2l-12 7.3q-1.1.6-1.1-.4Z',
  plus: 'M5 12h14M12 5v14',
  close: 'm6 6 12 12M6 18 18 6',
  code: 'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  check: 'm4 12 5 5L20 6',
  route:
    'M7 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0M21 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0M7 5h9.5a3.5 3.5 0 0 1 0 7h-9a3.5 3.5 0 0 0 0 7H17',
  undo: 'M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2',
  redo: 'M15 5l6 6-6 6m6-6H10a6 6 0 0 0-6 6v2',
  rotate: 'M3 4v6h6M4 10a8 8 0 1 1 .5 6',
  erase:
    'M10 20 3 13a1 1 0 0 1 0-1.4L13 2a1 1 0 0 1 1.4 0L22 9a1 1 0 0 1 0 1.5L12.5 20H10m-4-11 9.5 8M10 20h11',
  blocks: 'M3 7 12 2l9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
  picture:
    'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 17l5-4 3 2 5-6 5 5M9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  next: 'm9 6 6 6-6 6',
  projects: 'M2 6q0-2 2-2h5l2 2h9q2 0 2 2v10q0 2-2 2H4q-2 0-2-2Z',
  user: 'M14 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m10-13a4 4 0 1 1-8 0 4 4 0 1 1 8 0m7 2v6m3-3h-6',
  copy: 'M9 8h10q2 0 2 2v9q0 2-2 2H10q-2 0-2-2V10q0-2 1-2ZM4 16q-1 0-1-2V5q0-2 2-2h9q2 0 2 2',
  export: 'M12 3v12m-5-5 5 5 5-5M3 15v4q0 2 2 2h14q2 0 2-2v-4',
  upload: 'M12 15V3m-5 5 5-5 5 5M3 15v4q0 2 2 2h14q2 0 2-2v-4',
  file: 'M5 2h9l5 5v15H5ZM14 2v6h5M8 12h8M8 16h5',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  out: 'M6 18 18 6M8 6h10v10',
  time: 'M3 4v6h6m-5-1a9 9 0 1 1 1 8m7-10v5l3 2',
  pencil: 'M4 16 17 3a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20l-5 1Zm10-10 4 4',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2a16 16 0 0 1 0 20 16 16 0 0 1 0-20',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 5v2',
  stop: 'M5 5h14v14H5Z',
}
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('class', 'i-' + name)
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', paths[name])
  svg.append(path)
  return svg
}
export function el(tag, cls, ...children) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  node.append(...children)
  return node
}
export const p = (...items) => el('p', '', ...items)
export function button(label, symbol, fn, cls = '') {
  const b = el('button', cls, label)
  b.type = 'button'
  if (symbol) b.prepend(icon(symbol))
  b.onclick = async (e) => {
    if (b.dataset.running) return
    b.dataset.running = 'yes'
    b.setAttribute('aria-busy', 'true')
    try {
      await fn(e)
    } catch (error) {
      report(error)
    } finally {
      delete b.dataset.running
      b.removeAttribute('aria-busy')
    }
  }
  return b
}
export function tool(label, symbol, fn) {
  const b = button('', symbol, fn, 'tool')
  b.title = label
  b.setAttribute('aria-label', label)
  return b
}
export function link(label, href, symbol = 'out', cls = '') {
  const a = el('a', cls, label)
  a.href = href
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  if (symbol) a.prepend(icon(symbol))
  return a
}
let messageTimer
export function toast(text, bad = false) {
  const t = $('toast')
  t.hidden = false
  t.textContent = text
  t.classList.toggle('bad', bad)
  clearTimeout(messageTimer)
  messageTimer = setTimeout(() => (t.hidden = true), 4000)
}
export function report(error) {
  if (!$('modal').open) return toast(error.message, true)
  $('error').hidden = false
  $('error').textContent = error.message
}
export function modal(title, ...children) {
  $('modal-title').textContent = title
  $('body').replaceChildren(...children)
  $('error').hidden = true
  if (!$('modal').open) $('modal').showModal()
  $('modal').scrollTop = 0
}
export const close = () => $('modal').close()
$('dismiss').append(icon('close'))
$('dismiss').onclick = close
$('modal').onclick = (e) => {
  if (e.target === $('modal')) {
    const r = e.target.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
  }
}
export function download(name, data) {
  const a = el('a')
  a.href = URL.createObjectURL(
    data instanceof Blob
      ? data
      : new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }),
  )
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export function box(label, value) {
  const input = el('input', 'url')
  input.readOnly = true
  input.setAttribute('aria-label', label)
  input.value = value
  input.onclick = () => input.select()
  const b = button('Copy', 'copy', async () => {
    try {
      await navigator.clipboard.writeText(value)
      toast('Copied')
    } catch {
      input.focus()
      input.select()
      toast('Select Copy in your browser.')
    }
  })
  return el('div', 'copy', input, b)
}
export function fileButton(
  label,
  fn,
  accept = '.json,application/json',
  symbol = 'upload',
  limit = accept.startsWith('image') ? 8 * 1024 * 1024 : 384 * 1024,
) {
  const input = el('input')
  input.type = 'file'
  input.accept = accept
  input.hidden = true
  input.onchange = async () => {
    const f = input.files[0]
    if (!f) return
    try {
      if (f.size > limit) throw Error('Choose a smaller file.')
      await fn(f)
    } catch (error) {
      report(error)
    } finally {
      input.value = ''
    }
  }
  const b = button(label, symbol, () => input.click())
  const wrap = el('div', 'uploader', b, input)
  return wrap
}
export function textField(label, maxLength, value = '') {
  const input = el('input')
  input.type = 'text'
  input.required = true
  input.maxLength = maxLength
  input.value = value
  const node = el('label', 'field', label, input)
  return { input, node }
}
export const when = (at) =>
  new Date(at).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
