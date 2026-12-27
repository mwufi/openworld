import { $, el, button, icon } from './icons.js'
import { gameInfo, gameIcon, gameHeading } from './game-info.js'
import { summary, choices, confirmation, accessOptions } from './access.js'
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
  function screen(title, back) {
    show(title, back)
    panel.dataset.view = 'player'
  }
  function run(operation) {
    return async (e) => {
      e?.preventDefault()
      if (busy) return
      busy = true
      const area = content.firstChild
      $('panelBack').disabled = true
      actions.inert = content.inert = true
      panel.setAttribute('aria-busy', 'true')
      $('message').hidden = true
      try {
        await operation()
      } catch (error) {
        const canceled = error.name === 'NotAllowedError' || error.code === 4001
        const text = canceled ? 'Sign-in canceled.' : String(error.message || 'Try again.').slice(0, 190)
        if (panel.open && area === content.firstChild) message(text)
        else notify(text)
      } finally {
        busy = false
        $('panelBack').disabled = false
        actions.inert = content.inert = false
        panel.removeAttribute('aria-busy')
      }
    }
  }
  function auth(method, name, color) {
    return run(async () => {
      const linking = !!player.identity
      await player.signin(method, name || player.profile.name, color || player.profile.color)
      if (linking) account()
      else close()
      notify(linking ? 'Sign-in method added' : 'Signed in as ' + player.profile.name)
    })
  }
  function edit(create) {
    screen(create ? 'Create account' : 'Edit profile', passport)
    const form = el('form')
    const line = el('div', 'line')
    const name = el('input'),
      color = el('input')
    name.value = player.profile.name
    name.maxLength = 24
    name.required = true
    name.autocomplete = 'nickname'
    color.type = 'color'
    color.value = player.profile.color
    name.setAttribute('aria-label', 'Display name')
    color.setAttribute('aria-label', 'Player color')
    line.append(name, color)
    if (create)
      content.append(
        el(
          'p',
          '',
          'Choose a name and color. Your device will create a passkey so you can sign in with your screen lock. Guest saves stay in this browser.',
        ),
      )
    form.onsubmit = (e) => {
      if (create) return auth('register', name.value.trim(), color.value)(e)
      return run(async () => {
        await player.edit(name.value, color.value)
        passport()
        message(player.identity ? 'Profile saved.' : 'Saved on this device.')
      })(e)
    }
    form.append(line, el('button', 'primary', create ? 'Create passkey' : 'Save changes'))
    if (create) form.append(el('small', '', player.provider.issuer))
    content.append(form)
    name.focus()
    name.select()
  }
  function service() {
    screen('Account provider', signin)
    const form = el('form')
    const url = el('input')
    url.type = 'url'
    url.required = true
    url.setAttribute('aria-label', 'Provider URL')
    url.value = player.provider.issuer
    form.append(url, el('button', 'primary', 'Use this provider'))
    form.onsubmit = run(async () => {
      await player.useProvider(url.value)
      signin()
      message('Provider changed. Your accounts stay separate.')
    })
    content.append(
      el(
        'p',
        '',
        'Choose a service you trust. It handles sign-in and stores the data you choose to sync. It must recognize this browser at ' +
          location.origin +
          '.',
      ),
      form,
      button('Restore default', () => (url.value = player.defaultIssuer), 'subtle'),
    )
  }
  function wallet() {
    const linked = !!player.identity
    screen(linked ? 'Link a wallet' : 'Sign in with a wallet', linked ? account : signin)
    content.append(
      el(
        'p',
        '',
        linked
          ? 'This wallet will be able to sign in to your traveler.'
          : 'Sign a message to create or open your traveler. There’s no transaction or gas fee.',
      ),
      el(
        'p',
        '',
        'Your provider will see the wallet address. Games receive a separate ID. Use an Ethereum account you control, including on Base.',
      ),
      el('code', '', player.provider.issuer),
      button('Continue to wallet', auth('wallet')),
    )
  }
  function erase() {
    screen('Delete traveler', account)
    content.append(
      el(
        'p',
        '',
        'This permanently deletes ' +
          player.profile.name +
          ' and all their saves, scores, sign-ins and items from this provider. Games may keep data you shared.',
      ),
      el('code', '', player.provider.issuer),
    )
    const field = el('input')
    field.placeholder = 'Type DELETE to confirm'
    field.setAttribute('aria-label', field.placeholder)
    const submit = button(
      'Permanently delete traveler',
      run(async () => {
        if (field.value !== 'DELETE') return
        await player.signout(true)
        close()
        notify('Traveler deleted')
      }),
      'subtle warn',
    )
    submit.disabled = true
    field.oninput = () => (submit.disabled = field.value !== 'DELETE')
    content.append(field, submit)
  }
  function account() {
    screen('Account settings', passport)
    content.append(el('code', '', player.provider.issuer), el('h2', '', 'Sign-in methods'))
    for (const m of player.identity.methods) {
      content.append(
        row(
          m.kind === 'wallet' ? 'Ethereum wallet' : 'Passkey',
          'Added ' + new Date(m.created).toLocaleDateString(),
          'key',
        ),
      )
    }
    const methods = el('div', 'line')
    methods.append(button('Add passkey', auth('register'), 'subtle'), button('Link wallet', wallet, 'subtle'))
    content.append(methods, el('h2', '', 'Your data'))
    content.append(
      row(
        'Merge bookmarks',
        'Combine local and saved links. History stays here.',
        'bookmark',
        run(async () => {
          await player.syncBookmarks()
          message('Bookmarks merged.')
        }),
      ),
    )
    content.append(
      row(
        'Download my data',
        'Profile, permissions, keepsakes, saves and scores',
        'share',
        run(async () => {
          const data = await player.provider.account('export')
          const link = el('a')
          link.download = 'door-player.json'
          link.href = URL.createObjectURL(
            new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
          )
          link.click()
          setTimeout(() => URL.revokeObjectURL(link.href), 5000)
        }),
      ),
    )
    content.append(
      button('Delete traveler', erase, 'subtle warn'),
      button(
        'Sign out',
        run(async () => {
          await player.signout()
          close()
          notify('Signed out of Door')
        }),
        'subtle',
      ),
    )
  }
  // A game can ask once, but only the player can choose and submit access.
  // Opening this screen from the profile has no pending game request.
  function permissions(peer, reply) {
    const game = gameInfo(settings.worlds, peer.origin, [peer, ...player.data.history, ...player.data.stars])
    const allowed = player.permitted(game.origin)
    const signedIn = !!player.identity
    const scopes = choices(peer.permissions, allowed, signedIn)
    if (reply) panel.addEventListener('close', () => reply(null), { once: true })

    const { list, selected } = accessOptions(scopes, allowed, player.profile.name)
    function apply(values) {
      return run(async () => {
        const next = values()
        await player.setPermissions(game.origin, next)
        reply?.(next.length ? player.view(peer) : null)
        close()
        notify(confirmation(game.name, next))
      })
    }
    const title = reply ? game.name + ' is asking for access' : 'What can ' + game.name + ' use?'
    function review() {
      screen(reply ? 'Sharing request' : 'Game access', reply ? null : passport)
      const context = el('div', 'sharing-context')
      context.append(gameHeading(game, title))
      content.append(context)
      const cancel = button(reply ? 'Not now' : 'Cancel', reply ? close : passport, 'subtle')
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
            : 'These choices apply to your guest profile in this browser.',
        ),
      )
      content.append(list)
      const save = button(reply ? 'Allow selected' : 'Save permissions', apply(selected))
      function update() {
        const next = selected()
        const unchanged = allowed.length === next.length && next.every((s) => allowed.includes(s))
        save.disabled = !next.length || (!reply && unchanged)
      }
      list.onchange = update
      update()
      if (allowed.length && !reply) actions.append(button('Revoke access', revoke, 'subtle warn'))
      else actions.append(cancel)
      actions.append(save)
    }
    function revoke() {
      const remove = apply(() => [])
      if (!signedIn) return remove()
      screen('Revoke access?', review)
      content.append(
        gameHeading(game, game.name),
        el(
          'p',
          '',
          'Your saves and keepsakes stay in Door. If you reconnect, this site will get a new player ID. It may keep data you already shared.',
        ),
      )
      actions.append(button('Keep access', review, 'subtle'), button('Revoke access', remove, 'danger'))
    }
    review()
  }
  function overviewGame(peer, current = false) {
    const game = gameInfo(settings.worlds, peer.origin, [peer, ...player.data.history, ...player.data.stars])
    const scopes = player.permitted(peer.origin)
    const line = button('', () => permissions(peer), current ? 'game-row playing' : 'game-row')
    const info = el('div', 'game-copy')
    info.append(el('b', '', game.name))
    if (game.showHost) info.append(el('code', '', game.host))
    info.append(el('small', '', summary(scopes)))
    if (current) info.append(el('span', 'manage', scopes.length ? 'Manage sharing' : 'Choose what to share'))
    line.append(gameIcon(game), info, icon('forward'))
    return line
  }
  function signin() {
    screen('Sign in to Door', passport)
    content.append(
      el(
        'p',
        '',
        'Use the same sign-in method you used to create your account. Guest progress stays in this browser.',
      ),
      button(methods.passkey, auth('passkey')),
      button(methods.wallet, wallet, 'subtle'),
      row('Account provider', player.provider.issuer, 'globe', service),
    )
  }
  function passport() {
    screen('Your profile')
    const who = el('div', 'profile')
    const info = el('div')
    const status = player.identity ? 'Signed in to Door' : 'Guest on this device'
    info.append(el('b', '', player.profile.name), el('small', '', status))
    const editButton = button('Edit', () => edit(false), 'subtle')
    editButton.setAttribute('aria-label', 'Edit profile')
    editButton.prepend(icon('edit'))
    who.append(el('span', 'avatar'), info, editButton)
    content.append(who)
    if (!player.provider) {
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
    if (others.length) {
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
  return passport
}
