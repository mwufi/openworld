import { $, el, button } from './icons.js'

const labels = {
  identity: 'Recognize me with a player ID unique to this site',
  profile: 'Show my display name and color',
  saves: 'Save this game’s progress online',
  inventory: 'Read my keepsakes and where they came from',
  souvenirs: 'Save this game’s keepsakes, including past finds',
  scores: 'Post scores to this game’s leaderboard',
}
const methods = {
  register: 'Create a passkey',
  passkey: 'Sign in with a passkey',
  wallet: 'Use an Ethereum wallet',
}

export function passportUI({ player, nav, settings, show, close, row, message, notify }) {
  const panel = $('panel'),
    content = $('content')
  let busy = false
  function run(operation) {
    return async (e) => {
      e?.preventDefault()
      if (busy) return
      busy = true
      const area = content.firstChild
      content.inert = true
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
        content.inert = false
        panel.removeAttribute('aria-busy')
      }
    }
  }
  function back() {
    return button('Back', passport, 'subtle')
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
    show(create ? 'Create a traveler' : 'Edit traveler')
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
          'Use a passkey to come back on another device. Each game needs your permission to get your profile or save progress.',
        ),
      )
    form.onsubmit = (e) => {
      if (create) return auth('register', name.value.trim(), color.value)(e)
      return run(async () => {
        await player.edit(name.value, color.value)
        passport()
        message(player.identity ? 'Traveler saved.' : 'Saved on this device.')
      })(e)
    }
    form.append(line, el('button', 'primary', create ? 'Create passkey' : 'Save changes'))
    if (create) form.append(el('small', '', player.provider.issuer))
    content.append(form, back())
    name.focus()
    name.select()
  }
  function service() {
    show('Identity provider')
    const form = el('form')
    const url = el('input')
    url.type = 'url'
    url.required = true
    url.setAttribute('aria-label', 'Provider URL')
    url.value = player.provider.issuer
    form.append(url, el('button', 'primary', 'Use this provider'))
    form.onsubmit = run(async () => {
      await player.useProvider(url.value)
      passport()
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
      back(),
    )
  }
  function wallet() {
    const linked = !!player.identity
    show(linked ? 'Link a wallet' : 'Sign in with a wallet')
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
      back(),
    )
  }
  function erase() {
    show('Delete traveler')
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
    content.append(field, submit, back())
  }
  function account() {
    show('Account settings')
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
    content.append(button('Delete traveler', erase, 'subtle warn'), back())
  }
  function permissions(peer) {
    return new Promise((resolve) => {
      show('Game access')
      const allowed = player.permitted(peer.origin)
      const requested = new Set([...peer.permissions, ...allowed])
      content.append(el('code', '', peer.origin))
      content.append(
        el(
          'p',
          '',
          player.identity
            ? 'Any access gives this site its own player ID. Choose what else it can use.'
            : 'As a guest, you can share your local profile or keepsakes. Your progress stays on this device.',
        ),
      )
      let count = 0
      for (const s of requested) {
        if (!Object.hasOwn(labels, s) || (!player.identity && !['profile', 'inventory'].includes(s))) continue
        const input = el('input')
        input.type = 'checkbox'
        input.checked = allowed.includes(s)
        input.value = s
        const label = el('label', 'row permission')
        label.append(input, document.createTextNode(labels[s]))
        content.append(label)
        count++
      }
      if (player.identity && requested.has('scores'))
        content.append(el('p', '', 'Scores appear under “Player” unless you share your display name too.'))
      function apply(scopes) {
        return run(async () => {
          await player.setPermissions(peer.origin, scopes())
          const hasAccess = !!player.permitted(peer.origin).length
          resolve(hasAccess ? player.view(peer) : null)
          close()
          notify(hasAccess ? 'Game permissions saved' : 'Access removed')
        })
      }
      if (count)
        content.append(
          button(
            'Save permissions',
            apply(() => [...content.querySelectorAll('input:checked')].map((i) => i.value)),
          ),
        )
      else content.append(el('p', '', 'This game hasn’t asked for any available permissions.'))
      if (allowed.length)
        content.append(
          button(
            'Revoke access',
            apply(() => []),
            'subtle warn',
          ),
        )
      content.append(button('Cancel', close, 'subtle'))
      panel.addEventListener('close', () => resolve(null), { once: true })
    })
  }
  function passport() {
    show('Your traveler')
    const who = row(
      player.profile.name,
      player.identity ? new URL(player.provider.issuer).host : 'Guest on this device',
      'person',
      () => edit(false),
    )
    who.classList.add('traveler')
    who.title = 'Edit traveler'
    content.append(who)
    if (nav.current) {
      const current = nav.current
      const allowed = player.permitted(current.origin)
      content.append(
        row(
          'Game access',
          current.origin + ' · ' + (allowed.length ? allowed.length + ' allowed' : 'Private'),
          'key',
          () => permissions(current),
        ),
      )
    }
    if (!player.provider) {
      const open = el('a', 'primary link', 'Open in Door')
      open.href = settings.client + '/#visit=' + encodeURIComponent(nav.href || settings.home)
      open.rel = 'noreferrer noopener'
      content.append(
        el(
          'p',
          '',
          'You’re using this game’s guest viewer. Open the same entrance in Door to sign in. Guest progress stays on this site.',
        ),
        open,
      )
    } else if (!player.identity) {
      content.append(
        el('h2', '', 'Take your traveler with you'),
        button(methods.register, () => edit(true)),
        button(methods.passkey, auth('passkey'), 'subtle'),
        button(methods.wallet, wallet, 'subtle'),
        row('Identity provider', player.provider.issuer, 'globe', service),
      )
    } else {
      const others = player.grants.filter((g) => g.world !== nav.current?.origin)
      if (others.length) content.append(el('h2', '', 'Other games with access'))
      for (const g of others)
        content.append(
          row(new URL(g.world).host, g.scopes.join(', '), 'key', () =>
            permissions({ origin: g.world, permissions: g.scopes }),
          ),
        )
      content.append(row('Account settings', 'Sign-in methods, bookmarks and data', 'badge', account))
      content.append(
        button(
          'Sign out',
          run(async () => {
            await player.signout()
            close()
          }),
          'subtle',
        ),
      )
    }
  }
  let nextRequest = 0
  player.authorize = (peer) => {
    if (busy || panel.open || nav.busy || nextRequest > Date.now())
      throw Error('Open Game access from the player menu.')
    nextRequest = Date.now() + 30000
    return permissions(peer)
  }
  return passport
}
