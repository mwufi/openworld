// Plain scripts and local assets keep the guide usable from a downloaded folder.
const select = (selector) => document.querySelector(selector)
const all = (selector) => document.querySelectorAll(selector)

for (const button of all('[data-market]')) {
  button.addEventListener('click', () => {
    for (const item of all('[data-market]')) {
      item.setAttribute('aria-pressed', String(item === button))
      document.getElementById(item.dataset.market).hidden = item !== button
    }
  })
}

for (const button of all('[data-copy]')) {
  button.addEventListener('click', async () => {
    const code = document.getElementById(button.dataset.copy)
    try {
      await navigator.clipboard.writeText(code.textContent)
      button.textContent = 'Copied'
    } catch {
      const range = document.createRange()
      range.selectNodeContents(code)
      const selection = getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      button.textContent = 'Selected'
    }
    setTimeout(() => (button.textContent = 'Copy'), 1700)
  })
}

for (const button of all('[data-show]')) {
  button.addEventListener('click', () => {
    for (const item of all('[data-show]')) {
      item.setAttribute('aria-pressed', String(item === button))
      document.getElementById(item.dataset.show).hidden = item !== button
    }
  })
}

const scenes = [
  ['Sky Garden', 'Godot'],
  ['Azure Coast', 'Three.js'],
  ['Neon Rally', 'Canvas 2D'],
]
let view = 0
for (const button of all('[data-slide]')) {
  button.addEventListener('click', () => {
    view = (view + Number(button.dataset.slide) + scenes.length) % scenes.length
    all('.panorama img').forEach((image, i) => (image.hidden = i !== view))
    select('.scenes b').textContent = scenes[view][0]
    select('.scenes small').textContent = scenes[view][1]
  })
}

const film = select('#film')
if (film) {
  const video = film.querySelector('video')
  select('#watch').addEventListener('click', () => {
    film.showModal()
    video.play().catch(() => {}) // Controls remain available if the browser blocks autoplay.
  })
  film.querySelector('button').addEventListener('click', () => film.close())
  film.addEventListener('close', () => video.pause())
}

const localDemo =
  location.pathname.startsWith('/docs/') && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
if (localDemo && select('#play-local')) {
  select('#play-local').href = location.origin + '/'
  select('#play-local').hidden = false
}

const form = select('#builder')
if (form) {
  const name = select('#game-name')
  const target = select('#target')
  const copy = select('[data-copy="manifest-code"]')
  const download = select('#download')
  const code = select('#manifest-code')
  const problem = select('#problem')
  const clearFiles = select('#clear-files')
  const types = {
    poster: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' },
    video: { 'video/mp4': 'mp4', 'video/webm': 'webm' },
  }
  clearFiles.addEventListener('click', () => {
    select('#poster').value = select('#video').value = ''
    select('#poster').focus()
    form.dispatchEvent(new Event('input'))
  })

  function update() {
    const label = name.value.trim()
    const href = target.value.trim()
    const invalidText = /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u
    const invalidName = !label || label.length > 40 || invalidText.test(label)
    let invalidURL = true
    try {
      const url = new URL(href)
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      const validProtocol = url.protocol === 'https:' || (local && url.protocol === 'http:')
      invalidURL =
        !validProtocol ||
        url.username !== '' ||
        url.password !== '' ||
        invalidText.test(href) ||
        href.length > 2048 ||
        (url.hash !== '' && !/^#[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(url.hash))
    } catch {
      // Incomplete URLs are common while typing.
    }
    name.setAttribute('aria-invalid', String(invalidName))
    target.setAttribute('aria-invalid', String(invalidURL))
    const requires = Array.from(all('input[name="requires"]:checked'), (field) => field.value)
    const preview = {}
    let issue = '',
      count = 0
    for (const kind of ['poster', 'video']) {
      const field = select('#' + kind)
      const file = field.files[0]
      field.removeAttribute('aria-invalid')
      if (!file) continue
      count++
      const poster = kind === 'poster'
      const limit = poster ? 2 : 8
      if (!Object.hasOwn(types[kind], file.type) || !file.size || file.size > limit * 1024 * 1024) {
        field.setAttribute('aria-invalid', 'true')
        issue = poster
          ? 'Choose a JPEG, PNG, WebP or AVIF picture up to 2 MiB.'
          : 'Choose an MP4 or WebM clip up to 8 MiB.'
      } else {
        preview[kind] = './preview/' + (poster ? 'cover' : 'tour') + '.' + types[kind][file.type]
      }
    }
    clearFiles.hidden = !count
    select('#extras').textContent = [
      requires.length && requires.length + ' required',
      count && count + (count === 1 ? ' file' : ' files'),
    ]
      .filter(Boolean)
      .map((x) => ' · ' + x)
      .join('')
    copy.disabled = download.hidden = invalidName || Boolean(invalidURL) || !!issue
    if (copy.disabled) {
      problem.textContent = invalidName
        ? 'Enter a game name of 1 to 40 characters.'
        : invalidURL
          ? 'Use HTTPS or localhost without credentials. An optional entrance looks like #pier.'
          : issue
      code.textContent = 'Fix the field above to generate door.json.'
      download.removeAttribute('href')
      return
    }
    problem.textContent = ''
    const json = JSON.stringify(
      {
        protocol: 'doorway/2',
        name: label,
        runtime: './play/',
        ...(requires.length ? { requires } : {}),
        ...(count ? { preview } : {}),
        start: { z: 4, yaw: Math.PI },
        doors: [{ id: 'pier' }, { id: 'exit', z: 8, yaw: Math.PI, href }],
      },
      null,
      2,
    )
    code.textContent = json
    download.href = 'data:application/json;charset=utf-8,' + encodeURIComponent(json + '\n')
  }
  form.addEventListener('submit', (event) => event.preventDefault())
  form.addEventListener('input', update)
  update()

  // A Compose build can move the viewer away from port 8080.
  if (localDemo) {
    select('#track').href = location.origin + '/#visit=' + encodeURIComponent('http://localhost:8085/')
  }
}
