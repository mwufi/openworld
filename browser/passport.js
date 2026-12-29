import { $, el, button, icon } from './icons.js'
import { gameInfo, gameIcon, gameHeading } from './game-info.js'
import { summary, choices, confirmation, accessOptions } from './access.js'
import { profileFields } from './profile-fields.js'
import './passport.css'

const methods = {
  passkey: 'Sign in with a passkey',
  wallet: 'Use an Ethereum wallet',
}

export function passportUI({ player, nav, settings, show, close, row, message, notify }) {
  const panel = $('panel'),
    content = $('content'),
    actions = $('panelActions')
  let busy = false
  // Signing in reloads the game. Remember who asked, so the player can finish.
  let asking = null
  function screen(title, back) {
    show(title, back)
    panel.dataset.view = 'player'
  }
  function run(operation, progress = 'Waiting for your account provider…') {
    return async (e) => {
      e?.preventDefault()
      if (busy) return
      busy = true
      // The same dialog hosts unrelated screens. Closing it releases the
      // controls immediately, even if the provider is still responding.
      const trigger = document.activeElement
      const area = content.firstChild
      const current = () => panel.open && area === content.firstChild
      const delay = setTimeout(() => {
        if (!current()) return
        $('panelProgress').textContent = progress
        $('panelProgress').hidden = false
      }, 450)
      function complete(text, next) {
        if (current()) {
          next?.()
          if (panel.open && text) return message(text, true)
        }
        if (text) notify(text)
      }
      function release() {
        panel.removeEventListener('close', release)
        $('panelBack').disabled = false
        actions.inert = content.inert = false
        clearTimeout(delay)
        $('panelProgress').hidden = true
        content.removeAttribute('aria-busy')
      }
      panel.addEventListener('close', release)
      $('panelBack').disabled = true
      actions.inert = content.inert = true
      content.setAttribute('aria-busy', 'true')
      $('message').hidden = true
      try {
        await operation(complete)
      } catch (error) {
        const canceled = error.name === 'NotAllowedError' || error.code === 4001
        const text = canceled ? 'Sign-in canceled.' : String(error.message || 'Try again.').slice(0, 190)
        if (current()) message(text)
        else notify(text)
      } finally {
        busy = false
        release()
        if (current() && document.activeElement === document.body) trigger?.focus()
      }
    }
  }
  function auth(method, name, color) {
    return run(
      async (complete) => {
        const linking = !!player.identity
        await player.signin(method, name || player.profile.name, color || player.profile.color)
        if (linking) complete(method === 'wallet' ? 'Wallet linked.' : 'Passkey added.', security)
        else complete('Signed in as ' + player.profile.name, close)
      },
      method === 'wallet'
        ? 'Check your wallet for a signature request.'
        : 'Check your device for a passkey prompt.',
    )
  }
  function providerLink(back) {
    const link = button('', () => service(back), 'provider-link')
    const text = el('span')
    text.append(el('small', '', 'Account provider'), el('code', '', player.provider.issuer))
    link.append(text, el('span', '', 'Change'), icon('forward'))
    return link
  }
  function edit(create, draft = player.profile) {
    screen(create ? 'Create account' : 'Edit profile', passport)
    const { form, name, color } = profileFields(draft)
    const note = create
      ? 'Create a passkey to sign in with your fingerprint, face or screen lock. Your guest saves stay in this browser.'
      : 'Games can see your name and color only if you share your profile.'
    form.append(el('p', '', note), el('button', 'primary', create ? 'Create passkey' : 'Save changes'))
    form.onsubmit = (e) => {
      if (create) return auth('register', name.value.trim(), color.value)(e)
      return run(async (complete) => {
        await player.edit(name.value, color.value)
        complete(player.identity ? 'Profile saved.' : 'Saved on this device.', passport)
      })(e)
    }
    content.append(form)
    if (create) content.append(providerLink(() => edit(true, { name: name.value, color: color.value })))
    if (matchMedia('(pointer: fine)').matches) {
      name.focus()
      name.select()
    }
  }
  function service(back) {
    screen('Account provider', back)
    const form = el('form')
    const url = el('input')
    url.type = 'url'
    url.required = true
    url.value = player.provider.issuer
    url.spellcheck = false
    url.autocomplete = 'off'
    const label = el('label', 'field', 'Provider URL')
    label.append(url)
    form.append(label, el('button', 'primary', 'Use this provider'))
    form.onsubmit = run(async (complete) => {
      await player.useProvider(url.value)
      complete('Provider changed. Your accounts stay separate.', back)
    }, 'Checking the account provider…')
    content.append(
      el(
        'p',
        '',
        'This service handles sign-in and stores your synced data. Switch only if you trust the new provider. Your data won’t move.',
      ),
      form,
      button(
        'Restore default',
        () => {
          url.value = player.defaultIssuer
          url.focus()
        },
        'subtle',
      ),
      el('small', '', 'This provider needs to support ' + location.origin + '.'),
    )
  }
  function wallet() {
    const linked = !!player.identity
    screen(linked ? 'Link a wallet' : 'Sign in with a wallet', linked ? security : signin)
    content.append(
      el(
        'p',
        '',
        linked
          ? 'This Ethereum wallet will be able to sign in as ' + player.profile.name + '.'
          : 'Sign a message to open or create your Door account. There’s no transaction or gas fee.',
      ),
      el(
        'p',
        '',
        'Only use a wallet you control. Your provider will see the address. Games get a separate player ID when you grant access. Ethereum accounts on Base work too.',
      ),
      el('h2', '', 'Account provider'),
      el('code', '', player.provider.issuer),
    )
    actions.append(button('Continue to wallet', auth('wallet')))
  }
  function erase() {
    screen('Delete account', data)
    content.append(
      el(
        'p',
        '',
        'You’ll permanently lose the account for “' +
          player.profile.name +
          '” and its saves, scores, sign-in methods and keepsakes. Games may keep data you shared.',
      ),
      el('code', '', player.provider.issuer),
    )
    const field = el('input')
    const label = el('label', 'field', 'Type DELETE to confirm')
    field.autocomplete = 'off'
    field.spellcheck = false
    label.append(field)
    const submit = button(
      'Delete account',
      run(async (complete) => {
        if (field.value !== 'DELETE') return
        await player.signout(true)
        complete('Account deleted', close)
      }),
      'danger',
    )
    submit.disabled = true
    field.oninput = () => (submit.disabled = field.value !== 'DELETE')
    content.append(label)
    actions.append(button('Cancel', data, 'subtle'), submit)
  }
  function signout() {
    screen('Sign out of Door?', account)
    content.append(
      el(
        'p',
        '',
        'You’ll return to your guest profile. Your online saves and sharing choices stay with your account.',
      ),
    )
    actions.append(
      button('Stay signed in', account, 'subtle'),
      button(
        'Sign out',
        run(async (complete) => {
          await player.signout()
          complete(null, close)
        }),
      ),
    )
  }
  function security() {
    screen('Sign-in methods', account)
    const entries = el('div', 'settings-list')
    for (const m of player.identity.methods) {
      const isWallet = m.kind === 'wallet'
      entries.append(
        row(
          isWallet ? 'Ethereum wallet' : 'Passkey',
          'Added ' + new Date(m.created).toLocaleDateString(undefined, { dateStyle: 'medium' }),
          isWallet ? 'wallet' : 'key',
        ),
      )
    }
    const add = el('div', 'line')
    add.append(button('Add passkey', auth('register'), 'subtle'), button('Link wallet', wallet, 'subtle'))
    content.append(entries, add, el('h2', '', 'Account provider'), el('code', '', player.provider.issuer))
  }
  function data() {
    screen('Bookmarks and data', account)
    const options = el('div', 'settings-list')
    options.append(
      row(
        'Merge bookmarks',
        'Combine local and online bookmarks. History stays in this browser.',
        'bookmark',
        run(async (complete) => {
          await player.syncBookmarks()
          complete('Bookmarks merged.')
        }),
      ),
      row(
        'Download my data',
        'Get your profile, permissions, keepsakes, saves and scores.',
        'download',
        run(async (complete) => {
          const exportData = await player.provider.account('export')
          const link = el('a')
          link.download = 'door-player.json'
          link.href = URL.createObjectURL(
            new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' }),
          )
          link.click()
          setTimeout(() => URL.revokeObjectURL(link.href), 5000)
          complete('Download started.')
        }),
      ),
    )
    content.append(options, button('Delete account', erase, 'subtle warn'))
  }
  function account() {
    screen('Account settings', passport)
    const options = el('div', 'settings-list')
    options.append(
      row('Sign-in methods', 'View or add passkeys and wallets', 'key', security),
      row('Bookmarks and data', 'Sync bookmarks, export data or delete your account', 'bookmark', data),
    )
    content.append(options)
    actions.append(button('Sign out', signout, 'subtle'))
  }
  function describe(peer) {
    return gameInfo(settings.worlds, peer.origin, [peer, ...player.data.history, ...player.data.stars])
  }
  // Only the player can choose and submit access.
  // Opening this screen from the profile has no pending game request.
  function permissions(peer, reply, back = passport) {
    const game = describe(peer)
    const allowed = player.permitted(game.origin)
    const signedIn = !!player.identity
    const scopes = choices(peer.permissions, allowed, signedIn)
    if (reply) panel.addEventListener('close', () => reply(null), { once: true })

    const { list, selected } = accessOptions(scopes, allowed, player.profile.name)
    function apply(values) {
      return run(
        async (complete) => {
          const next = values()
          await player.setPermissions(game.origin, next)
          reply?.(next.length ? player.view(peer) : null)
          complete(confirmation(game.name, next), close)
        },
        'Updating sharing for ' + game.name + '…',
      )
    }
    const title = reply ? game.name + ' is asking for access' : 'What can ' + game.name + ' use?'
    function refresh() {
      if (busy || !panel.open) return
      const updated = player.permitted(game.origin)
      if (updated.length === allowed.length && updated.every((item) => allowed.includes(item))) return
      reply?.(null)
      if (nav.current === peer) permissions(peer, null, back)
      else back()
      message('Permissions changed in another tab. Review your choices again.')
    }
    function review() {
      screen(reply ? 'Sharing request' : 'Game access', reply ? null : back)
      player.externalAccess = refresh
      const context = el('div', 'sharing-context')
      context.append(gameHeading(game, title))
      content.append(context)
      const cancel = button(reply ? 'Not now' : 'Cancel', reply ? close : back, 'subtle')
      if (!scopes.length) {
        const signIn = !signedIn && choices(peer.permissions, allowed, true).length
        content.append(
          el(
            'p',
            '',
            signIn
              ? 'This game needs a Door account for the features it requested. You can keep playing as a guest.'
              : 'This game hasn’t requested any access.',
          ),
        )
        actions.append(cancel)
        if (signIn && player.provider)
          actions.append(
            button('Sign in to Door', () => {
              reply?.(null)
              if (reply) asking = game.origin
              signin()
            }),
          )
        return
      }
      context.append(
        el(
          'p',
          '',
          signedIn
            ? 'If you share anything, this site gets a player ID that only works here.'
            : player.provider && peer.permissions.includes('saves') && !reply
              ? 'You’re playing as a guest. Sign in from Profile to choose whether to save online.'
              : 'These choices apply to your guest profile in this browser.',
        ),
      )
      content.append(list)
      const save = button(reply ? 'Allow selected' : 'Save permissions', apply(selected))
      const canRevoke = allowed.length && !reply
      const remove = canRevoke && button('Revoke access', revoke, 'subtle warn')
      function update() {
        const next = selected()
        if (canRevoke && !next.length) {
          actions.replaceChildren(cancel, button('Revoke access', revoke, 'danger'))
          return
        }
        const unchanged = allowed.length === next.length && next.every((s) => allowed.includes(s))
        save.disabled = !next.length || (!reply && unchanged)
        actions.replaceChildren(remove || cancel, save)
      }
      list.onchange = update
      update()
    }
    function revoke() {
      const remove = apply(() => [])
      if (!signedIn) return remove()
      screen('Revoke access?', review)
      player.externalAccess = refresh
      content.append(
        gameHeading(game, game.name),
        el(
          'p',
          '',
          'Your saves and keepsakes stay in Door. This site may keep data you already shared, and will recognize you if you allow access again.',
        ),
      )
      actions.append(
        button('Keep access', () => permissions(peer, null, back), 'subtle'),
        button('Revoke access', remove, 'danger'),
      )
    }
    review()
  }
  function overviewGame(peer, current = false, back = passport, game = describe(peer)) {
    const scopes = player.permitted(peer.origin)
    const line = button('', () => permissions(peer, null, back), current ? 'game-row playing' : 'game-row')
    line.title = peer.origin
    const info = el('div', 'game-copy')
    info.append(el('b', '', game.name))
    if (game.showHost) info.append(el('code', '', game.host))
    info.append(el('small', '', summary(scopes)))
    if (current) info.append(el('span', 'manage', scopes.length ? 'Manage sharing' : 'Choose what to share'))
    line.append(gameIcon(game), info, icon('forward'))
    return line
  }
  function connected(query = '') {
    screen('Connected games', passport)
    player.externalAccess = () => panel.open && connected(search.value)
    const search = el('input')
    search.type = 'search'
    search.value = query
    search.placeholder = 'Search by game or site'
    search.setAttribute('aria-label', search.placeholder)
    const list = el('div', 'game-list')
    const entries = player.grants.map(({ world, scopes }) => {
      const peer = nav.current?.origin === world ? nav.current : { origin: world, permissions: scopes }
      const game = describe(peer)
      const entry = overviewGame(peer, false, () => connected(search.value), game)
      const terms = (game.name + ' ' + world).toLowerCase()
      return { entry, terms }
    })
    function filter() {
      const value = search.value.trim().toLowerCase()
      const matches = entries.filter(({ terms }) => terms.includes(value))
      list.replaceChildren(...matches.map(({ entry }) => entry))
      if (!matches.length) list.append(el('p', '', 'No games match your search.'))
    }
    search.oninput = filter
    filter()
    content.append(search, list)
  }
  function signin() {
    screen('Sign in to Door', passport)
    content.append(
      el('p', '', 'Choose a sign-in method for your Door account. Your guest saves stay in this browser.'),
      button(methods.passkey, auth('passkey')),
      button(methods.wallet, wallet, 'subtle'),
      button('Create account', () => edit(true), 'subtle'),
      providerLink(signin),
    )
  }
  function passport() {
    screen('Your profile')
    player.externalAccess = () => panel.open && passport()
    const who = el('div', 'profile')
    const info = el('div')
    const status = !player.identity
      ? 'Guest on this device'
      : player.provider.issuer === player.defaultIssuer
        ? 'Signed in to Door'
        : 'Signed in via ' + new URL(player.provider.issuer).host
    info.append(el('b', '', player.profile.name), el('small', '', status))
    const editButton = button('Edit', () => edit(false), 'subtle')
    editButton.setAttribute('aria-label', 'Edit profile')
    editButton.prepend(icon('edit'))
    who.append(el('span', 'avatar'), info, editButton)
    content.append(who)
    if (!settings.api) {
      content.append(
        el(
          'p',
          '',
          'This is the guest edition. Your profile and progress stay in this browser on this site.',
        ),
      )
    } else if (!player.provider) {
      const open = el('a', 'primary link', 'Open in Door')
      open.href = settings.client + '/#visit=' + encodeURIComponent(nav.href || settings.home)
      open.rel = 'noreferrer noopener'
      content.append(
        el('p', '', 'Your guest progress stays on this site. Open this game in Door to sign in.'),
        open,
      )
    } else if (!player.identity) {
      const welcome = el('div', 'line')
      welcome.append(
        button('Create account', () => edit(true)),
        button('Sign in', signin, 'subtle'),
      )
      content.append(
        el(
          'p',
          '',
          'Your progress stays in this browser. With a Door account, you choose which games can save online.',
        ),
        welcome,
      )
    }

    const current = nav.current
    if (current) content.append(el('h2', '', 'Playing now'), overviewGame(current, true))
    const others = player.grants.filter((grant) => grant.world !== current?.origin)
    if (others.length > 3) {
      content.append(
        row('Connected games', 'Review sharing for ' + player.grants.length + ' games', 'link', () =>
          connected(),
        ),
      )
    } else if (others.length) {
      const games = el('div', 'game-list')
      content.append(
        el(
          'h2',
          '',
          current && player.permitted(current.origin).length ? 'Other connected games' : 'Connected games',
        ),
        games,
      )
      for (const { world, scopes } of others)
        games.append(overviewGame({ origin: world, permissions: scopes }))
    }
    if (player.identity) {
      const settingsLink = row('Account settings', '', 'settings', account)
      settingsLink.classList.add('settings-link')
      content.append(settingsLink)
    }
  }
  let nextRequest = 0
  player.authorize = (peer) => {
    if (busy || panel.open || nav.busy || nextRequest > Date.now())
      throw Error('Open Game access from the player menu.')
    nextRequest = Date.now() + 30000
    return new Promise((resolve) => permissions(peer, resolve))
  }
  function available() {
    if (busy) notify('Your last request is still in progress', 'refresh')
    return !busy
  }
  return {
    open: () => {
      asking = null
      if (available()) passport()
    },
    arrived(peer) {
      const waiting = asking === peer.origin && player.identity
      asking = null
      if (waiting) permissions(peer, null, close)
    },
    review: (peer, back) => available() && permissions(peer, null, back),
  }
}
