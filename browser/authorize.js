// A dedicated top-level consent page. No game frames, previews or automatic approvals.
import { Provider } from './provider.js'
import { gameHeading, gameInfo } from './game-info.js'
import { $ } from './icons.js'

const title = document.querySelector('h1')
const content = $('content')
let busy = false
function showError(error) {
  const canceled = error.name === 'NotAllowedError' || error.code === 4001
  $('message').textContent = canceled
    ? 'Sign-in canceled. You can try again.'
    : error.message || 'Sign-in failed.'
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
      if ($('message').hidden) title.focus()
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
  let provider = new Provider(settings.api)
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
  const game = gameInfo(settings.worlds, world)
  $('world').append(gameHeading(game, game.art ? game.name : 'Game website'))
  $('world').hidden = false
  $('cancel').hidden = false
  $('cancel').onclick = action(() => leave(cancel))
  function consent(player) {
    title.textContent = 'Allow sign-in?'
    $('description').textContent =
      'This site will get a unique player ID so it can recognize you when you return.'
    $('name').textContent = player.name
    document.querySelector('.avatar').style.setProperty('--avatar', player.color)
    $('allow').hidden = false
    $('login').hidden = true
    $('approve').hidden = false
    $('allow').onclick = action(async () => {
      const reply = await provider.account('oauth/approve', 'POST', request)
      leave(reply.location)
    })
  }
  $('switch').onclick = action(() => {
    // A credential presented with a session would link it to that account.
    // Start fresh and replace the saved session only on successful sign-in.
    provider = new Provider(settings.api)
    login()
  })
  if (provider.restore()) {
    try {
      return consent(await provider.account('me'))
    } catch (e) {
      if (e.status !== 401) throw e
      provider.forget()
    }
  }
  login()
  function login() {
    title.textContent = 'Sign in with Door'
    $('description').textContent =
      'Choose how to sign in. You’ll review the request before this game gets access.'
    $('allow').hidden = $('approve').hidden = true
    $('login').hidden = false
    for (const method of ['passkey', 'register', 'wallet']) {
      $(method).onclick = action(async () => consent(await provider.authenticate(method, 'Traveler')))
    }
  }
}
start().catch((error) => {
  $('description').textContent = 'This sign-in request couldn’t be verified.'
  $('home').hidden = false
  showError(error)
})
