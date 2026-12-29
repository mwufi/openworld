// Only the URL is specific to a destination. No guest script runs in this page.
export function destination(value, origin) {
  const url = new URL(value)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.username || url.password || (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) {
    throw Error('Use HTTPS, or HTTP on localhost, without credentials.')
  }
  if (url.origin === origin) throw Error('Use a separate origin for the other world. A different port works.')
  return url
}

export function validPose(p) {
  return (
    !!p &&
    [p.x, p.y, p.z, p.yaw, p.pitch, p.fov].every(Number.isFinite) &&
    p.fov >= 20 &&
    p.fov <= 135 &&
    Math.abs(p.pitch) <= Math.PI / 2 &&
    Math.hypot(p.x, p.y, p.z) < 10000
  )
}

export function validExit(p) {
  return validPose(p) && p.z >= 0 && p.z <= 0.5 && Math.abs(p.x) <= 1.6 && Math.abs(p.y - 1.6) <= 0.1
}

export function connect(container, url, receive, failed) {
  const iframe = document.createElement('iframe')
  iframe.title = 'Destination world'
  iframe.tabIndex = -1
  iframe.referrerPolicy = 'origin'
  // A hosted world keeps its own origin so it can load its own WASM assets.
  // Only the bundled offline copy uses srcdoc and an opaque origin.
  iframe.sandbox = url ? 'allow-scripts allow-same-origin' : 'allow-scripts'
  const channel = new MessageChannel()
  const port = channel.port1
  let live = true,
    last = performance.now(),
    loaded = false
  function close() {
    live = false
    clearInterval(watch)
    port.close()
    iframe.remove()
  }
  function fail(message) {
    if (!live) return
    close()
    failed(message)
  }
  const watch = setInterval(() => {
    if (document.hidden) {
      last = performance.now()
      return
    }
    if (performance.now() - last > (loaded ? 16000 : 55000))
      fail(
        loaded ? 'World stopped responding' : 'No Doorway response. Check the URL and embedding permissions.',
      )
  }, 1000)
  port.onmessage = ({ data }) => {
    if (!live || !data || typeof data !== 'object') return
    if (data.type === 'error') return fail('The destination could not start.')
    if (data.type === 'ready') {
      if (
        loaded ||
        data.protocol !== 'doorway/1' ||
        !['name', 'engine', 'action'].every((k) => typeof data[k] === 'string' && data[k].length <= 36)
      ) {
        return fail('This world needs the Doorway v1 adapter.')
      }
      loaded = true
    } else if (!loaded || !['frame', 'exit'].includes(data.type) || !validPose(data.pose)) return
    last = performance.now()
    receive(data)
  }
  iframe.onload = () => {
    if (!live) return
    try {
      iframe.contentWindow.postMessage({ type: 'connect', protocol: 'doorway/1' }, url ? url.origin : '*', [
        channel.port2,
      ])
    } catch {
      fail('The destination reloaded. Reconnect to continue.')
    }
  }
  if (url) iframe.src = url.href
  else iframe.srcdoc = window.bundledWorld
  container.replaceChildren(iframe)
  return {
    close,
    send: (message) => {
      if (live) port.postMessage(message)
    },
  }
}
