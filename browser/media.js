import { el, button } from './icons.js'

// A manifest is untrusted. Fetch only the declared same-origin resources,
// without sending credentials or following redirects to another site.
async function file(href, video, signal) {
  const response = await fetch(href, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  })
  const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
  const types = video ? ['video/mp4', 'video/webm'] : ['image/png', 'image/jpeg', 'image/webp', 'image/avif']
  if (!response.ok || !types.includes(type)) {
    await response.body?.cancel()
    throw Error('Invalid preview.')
  }
  const limit = video ? 8 * 1024 * 1024 : 2 * 1024 * 1024
  const chunks = [],
    reader = response.body.getReader()
  let size = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    if ((size += value.length) > limit) {
      await reader.cancel()
      throw Error('Oversized preview.')
    }
    chunks.push(value)
  }
  signal.throwIfAborted()
  const url = URL.createObjectURL(new Blob(chunks, { type }))
  signal.addEventListener('abort', () => URL.revokeObjectURL(url), { once: true })
  return url
}

export function previewBox({ name, media }, signal) {
  const box = el('div', 'media-preview')
  const still = el('img')
  still.alt = 'Preview of ' + name
  still.hidden = true
  const status = el('p', '', 'Loading preview…')
  status.setAttribute('role', 'status')
  const play = button('Watch preview', watch, 'subtle')
  play.hidden = !media.video
  const video = el('video')
  video.playsInline = true
  video.controls = true
  video.muted = true
  video.hidden = true
  video.setAttribute('aria-label', name + ' preview')
  box.append(still, video, status, play)
  let watching = false
  if (media.poster) {
    file(media.poster, false, signal)
      .then(async (url) => {
        still.src = url
        await still.decode()
        if (!watching) {
          still.hidden = false
          status.hidden = true
        }
      })
      .catch(() => {
        if (!watching) status.textContent = 'The picture is unavailable.'
      })
  } else status.hidden = true

  async function watch() {
    play.hidden = true
    watching = true
    status.hidden = false
    status.textContent = 'Loading video…'
    try {
      video.src = await file(media.video, true, signal)
      still.hidden = true
      video.hidden = false
      status.hidden = true
      await video.play()
    } catch {
      if (signal.aborted) return
      if (video.readyState || video.networkState === 2) return
      video.hidden = true
      still.hidden = !still.naturalWidth
      status.hidden = false
      status.textContent = 'The video is unavailable.'
    }
  }
  signal.addEventListener(
    'abort',
    () => {
      video.pause()
      video.removeAttribute('src')
      video.load()
    },
    { once: true },
  )
  return box
}
