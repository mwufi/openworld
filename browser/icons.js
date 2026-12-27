// Small line icons for the browser chrome. Only local artwork goes into HTML.
const paths = {
  back: 'M14.5 5 7.5 12l7 7',
  forward: 'M9.5 5 16.5 12l-7 7',
  up: 'M5 14l7-7 7 7',
  down: 'M5 10l7 7 7-7',
  home: 'M4 20V11a8 8 0 0 1 16 0v9H4Zm5 0v-9a3 3 0 0 1 6 0v9m-3-5h.1',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18',
  refresh: 'M20 5v5h-5m5 0a8.3 8.3 0 1 0-.7 6',
  star: 'm12 2 3 6.4 7 .9-5.1 5 .9 7-5.8-3.4-5.8 3.4.9-7-5.1-5 7-.9Z',
  bookmark: 'M6 20V5q0-2 2-2h8q2 0 2 2v15l-6-4z',
  share: 'M12 15V3m-4 4 4-4 4 4M6 10H4v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9h-2',
  bag: 'M5 9a7 7 0 0 1 14 0v10q0 2-2 2H7q-2 0-2-2ZM9 3.5q3-5 6 0M5 11h14M9 11v3',
  person: 'M5 20c0-8 14-8 14 0M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  party: 'M2 20q0-6 7-6t7 6M12.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0ZM16 5q6 3 0 6m2 3q4 1 4 6',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.01',
  close: 'M6 6l12 12M6 18 18 6',
  check: 'm4 13 5 5L20 6',
  add: 'M5 12h14m-7-7v14',
  send: 'M3 4l18 8-18 8 2-8Zm2 8h16',
  turn: 'M5 9a8 8 0 1 1 1.5 9M5 4v6h6',
  fullscreen: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  mouse: 'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0ZM12 6v4',
  bolt: 'M13 2 4 14h7l-1 8 10-13h-8Z',
  wave: 'M3 9q2-4 6 0t6 0 6 0M3 15q2-4 6 0t6 0 6 0',
  flag: 'M5 22V4q5-3 8 0t7 0v10q-4 3-7 0t-8 0',
  moon: 'M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Z',
  key: 'M13 15 6 22l-4-4 7-7a7 7 0 1 1 4 4ZM15 8h1',
  gem: 'M2 9l5-6h10l5 6-10 13ZM2 9h20M8 9l4-6 4 6-4 13Z',
  badge: 'M18 9a6 6 0 1 1-12 0 6 6 0 1 1 12 0ZM8 14l-2 7 6-3 6 3-2-7',
  inspect: 'm12 2 9 5v10l-9 5-9-5V7Zm0 20V12l9-5M3 7l9 5',
  link: 'm10 13 4-4m-5 0L6 12a4 4 0 1 0 6 6l3-3M9 9l3-3a4 4 0 1 1 6 6l-3 3',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  edit: 'm15 5 4 4m-16 12 5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16Z',
  settings:
    'M10 3h4l.8 2.1 2 .9 2.1-.8 2 3.5-1.7 1.7v3.2l1.7 1.7-2 3.5-2.1-.8-2 .9L14 21h-4l-.8-2.1-2-.9-2.1.8-2-3.5 1.7-1.7v-3.2L3.1 8.7l2-3.5 2.1.8 2-.9ZM15.3 12a3.3 3.3 0 1 1-6.6 0 3.3 3.3 0 1 1 6.6 0',
  wallet: 'M19 9V6H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14v-4M4 6l12-3v3m5 4h-5a3 3 0 1 0 0 6h5zM16 13h.1',
  mic: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18v4',
}
export function icon(name) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  node.setAttribute('viewBox', '0 0 24 24')
  node.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(node.namespaceURI, 'path')
  path.setAttribute('d', Object.hasOwn(paths, name) ? paths[name] : paths.globe)
  node.append(path)
  return node
}
export const $ = (id) => document.getElementById(id)
export function el(tag, cls, text) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text != null) node.textContent = text
  return node
}
export function button(text, click, cls = 'primary') {
  const b = el('button', cls, text)
  b.type = 'button'
  b.onclick = click
  return b
}
export function symbols() {
  for (const node of document.querySelectorAll('[data-icon]')) node.prepend(icon(node.dataset.icon))
}
