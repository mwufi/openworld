// A dedicated top-level consent page. No game frames, previews or automatic approvals.
import { Provider, announceAccess } from './provider.js'
import { gameHeading, gameInfo } from './game-info.js'
import { $, el } from './icons.js'
import { profileFields } from './profile-fields.js'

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
function action(fn, progress) {
  return async (event) => {
    event.preventDefault()
    if (busy) return
    const trigger = document.activeElement
    content.inert = busy = true
    const pending =
      progress &&
      setTimeout(() => {
        $('progress').textContent = progress
        $('progress').hidden = false
      }, 450)
    $('message').hidden = true
    try {
      await fn()
    } catch (error) {
      showError(error)
    } finally {
      clearTimeout(pending)
      $('progress').hidden = true
      content.inert = busy = false
      if ($('message').hidden) title.focus()
      else trigger?.focus()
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
  function step(id, heading, description) {
    title.textContent = heading
    $('description').textContent = description
    for (const section of ['login', 'creation', 'ethereum', 'approve']) $(section).hidden = id !== section
    $('allow').hidden = id !== 'approve'
    $('back').hidden = id !== 'creation' && id !== 'ethereum'
  }
  function consent(player) {
    step(
      'approve',
      'Allow sign-in?',
      'This site will get a unique player ID so it can recognize you when you return.',
    )
    $('name').textContent = player.name
    $('approve').querySelector('.avatar').style.setProperty('--avatar', player.color)
    $('allow').onclick = action(async () => {
      const reply = await provider.account('oauth/approve', 'POST', request)
      announceAccess(player, world)
      leave(reply.location)
    })
    $('switch').onclick = action(() => {
      // Presenting a credential with a session would link it to that account.
      // Replace the saved session only after a successful sign-in.
      const previous = provider
      provider = new Provider(settings.api)
      $('previous').hidden = false
      $('previous').textContent = 'Back to ' + player.name
      $('previous').onclick = action(() => {
        provider = previous
        consent(player)
      })
      login()
    })
  }
  const { form, name, color } = profileFields({ name: 'Traveler', color: '#55d5b2' })
  form.append(el('button', 'primary', 'Create passkey'))
  $('creation').append(form)
  form.onsubmit = action(async () => {
    consent(await provider.authenticate('register', name.value.trim(), color.value))
  }, 'Finish creating your passkey on this device.')
  $('register').onclick = action(() =>
    step(
      'creation',
      'Create account',
      'Choose your Door profile, then create a passkey with your fingerprint, face or screen lock. You’ll review access next.',
    ),
  )
  $('wallet').onclick = action(() =>
    step(
      'ethereum',
      'Sign in with a wallet',
      'Use an Ethereum wallet to open or create your Door account. You’ll review access next.',
    ),
  )
  $('continue').onclick = action(
    async () => consent(await provider.authenticate('wallet', 'Traveler')),
    'Check your wallet to finish signing in.',
  )
  $('back').onclick = action(login)
  $('passkey').onclick = action(
    async () => consent(await provider.authenticate('passkey')),
    'Use your passkey to finish signing in.',
  )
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
    step(
      'login',
      'Sign in with Door',
      'Choose how to sign in. You’ll review the request before this game gets access.',
    )
  }
}
start().catch((error) => {
  $('description').textContent = 'This sign-in request couldn’t be verified.'
  $('home').hidden = false
  showError(error)
})
