// A dedicated top-level consent page. No game frames, previews or automatic approvals.
import { Provider } from './provider.js'

const $ = (id) => document.getElementById(id)
const content = $('content')
let busy = false
function showError(error) {
  $('message').textContent = error.message || 'Sign-in failed.'
  $('message').hidden = false
}
function action(fn) {
  return async () => {
    if (busy) return
    content.inert = busy = true
    $('message').hidden = true
    try {
      await fn()
    } catch (error) {
      showError(error)
    } finally {
      content.inert = busy = false
    }
  }
}
async function start() {
  if (window.top !== window) throw Error('Open the sign-in page directly.')
  const settings = await fetch('./client.json', { cache: 'no-store' }).then((r) => r.json())
  if (settings.site || settings.client !== location.origin)
    throw Error('Use the registered Door browser to sign in.')
  const params = new URLSearchParams(location.search)
  if (new Set(params.keys()).size !== params.size) throw Error('Duplicate sign-in parameters.')
  const request = Object.fromEntries(params)
  const provider = new Provider(settings.api)
  await provider.discover()
  const { world, cancel } = await provider.send('/v1/oauth/inspect', 'POST', request)
  function leave(target) {
    const url = new URL(target)
    if (
      url.origin !== world ||
      url.origin + url.pathname !== request.redirect_uri ||
      url.searchParams.get('state') !== request.state ||
      url.searchParams.get('iss') !== provider.issuer
    )
      throw Error('Unexpected return address.')
    location.replace(url)
  }
  $('world').textContent = world
  $('world').hidden = false
  $('cancel').hidden = false
  $('cancel').onclick = action(() => leave(cancel))
  function consent(player) {
    $('description').textContent = 'Allow this game to recognize you?'
    $('name').textContent = player.name
    document.documentElement.style.setProperty('--accent', player.color)
    $('login').hidden = true
    $('approve').hidden = false
    $('allow').onclick = action(async () => {
      const reply = await provider.account('oauth/approve', 'POST', request)
      leave(reply.location)
    })
  }
  if (provider.restore()) {
    try {
      return consent(await provider.account('me'))
    } catch (e) {
      if (e.status !== 401) throw e
      provider.forget()
    }
  }
  $('description').textContent = 'Choose a sign-in method, then review this game’s request.'
  $('login').hidden = false
  for (const method of ['passkey', 'register', 'wallet']) {
    $(method).onclick = action(async () => consent(await provider.authenticate(method, 'Traveler')))
  }
}
start().catch((error) => {
  $('description').textContent = 'This sign-in request couldn’t be verified.'
  $('home').hidden = false
  showError(error)
})
