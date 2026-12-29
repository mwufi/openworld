import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { account } from '../examples/player-service/test/client.js'
import { gameVerifier } from '../examples/player-service/examples/verify.js'
import { launch, visit, api, capture, games, client } from './web.mjs'

test(
  'passkey, linked wallet, scoped game services, session restore and revocation',
  { timeout: 140000 },
  async (t) => {
    const browser = await launch(t)
    const page = await browser.newPage({ viewport: { width: 960, height: 740 } })
    page.setDefaultTimeout(25000)
    const errors = [],
      requests = []
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.log('page error', e.message)
    })
    page.on('request', (req) => requests.push(req.url()))
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('WebAuthn.enable')
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    })
    const wallet = account()
    await page.exposeFunction('testWallet', async ({ method, params }) => {
      if (method === 'eth_requestAccounts') return [wallet.address]
      if (method === 'eth_chainId') return '0x2105'
      assert.equal(method, 'personal_sign')
      assert.equal(params[1], wallet.address)
      return wallet.signMessage({ message: { raw: params[0] } })
    })
    await page.addInitScript(() => {
      window.ethereum = { request: window.testWallet }
    })
    // Keep this test focused on the provider. The full preview runs in network.mjs.
    await page.route(games[1] + '.well-known/door.json', (route) =>
      route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } }),
    )
    const rally = games[2],
      site = new URL(rally).origin,
      issuer = new URL(api).origin
    // Exercise the real game's public SDK without adding a debug global to the build.
    await page.route(rally + 'play/race.js', async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()) + '\nwindow.adapter = door;' })
    })
    const click = (text) => page.getByRole('button', { name: text, exact: true }).click()
    const profile = () => page.locator('#passport').click()
    const shot = async (name) => {
      if (capture) await page.screenshot({ path: 'previews/' + name + '.png' })
    }
    const ready = async () => {
      await page.locator('#loading').waitFor({ state: 'hidden' })
      await page.locator('#title').getByText('Neon Rally').waitFor()
      const frame = page.frames().find((f) => f.url().startsWith(rally + 'play/'))
      assert.ok(frame)
      await frame.waitForFunction(() => window.adapter?.active)
      return frame
    }
    async function connected() {
      await page.locator('#passport.connected').waitFor()
      await page.locator('#panel').waitFor({ state: 'hidden' })
      return ready()
    }
    try {
      await page.goto(visit(rally))
      let frame = await ready()
      assert.equal(
        requests.some((r) => r.startsWith(api)),
        false,
      )
      await frame.evaluate(() => {
        window.requested = adapter.connect()
      })
      const dialog = page.getByRole('dialog')
      await dialog.getByRole('heading', { name: 'Sharing request' }).waitFor()
      assert.equal(await dialog.getByRole('checkbox').count(), 2)
      assert.equal(await dialog.locator('code').innerText(), site)
      assert.equal(await dialog.getByRole('button', { name: 'Allow selected' }).isDisabled(), true)
      await click('Not now')
      assert.equal(await frame.evaluate(() => window.requested), null)
      assert.equal(await frame.evaluate(() => adapter.player), null)
      assert.ok(!requests.some((r) => r.startsWith(api)))
      const opener = page.getByRole('button', { name: 'Profile and permissions' })
      await opener.focus()
      await page.keyboard.press('Space')
      assert.equal(await page.evaluate(() => document.activeElement.id), 'panelTitle')
      await dialog.locator('.playing').focus()
      await page.keyboard.press('Enter')
      await dialog.getByText(/Sign in from Profile to choose whether to save online/).waitFor()
      const first = dialog.getByRole('checkbox').first()
      await first.focus()
      await page.keyboard.press('Space')
      assert.ok(await first.isChecked())
      await page.keyboard.press('Escape')
      assert.equal(await page.evaluate(() => document.activeElement.id), 'passport')
      assert.equal(await frame.evaluate(() => adapter.player), null)
      await page.keyboard.press('p')
      await shot('guest')
      await click('Create account')
      await page.getByLabel('Display name', { exact: true }).fill('Mira')
      await click('Mint')
      assert.equal(await page.getByLabel('Player color', { exact: true }).inputValue(), '#55d5b2')
      await click('Create passkey')
      frame = await connected()
      console.log('registered with a discoverable passkey')
      assert.equal(await frame.evaluate(() => adapter.player), null)
      assert.ok(
        await frame.evaluate(() =>
          adapter.ticket().then(
            () => false,
            () => true,
          ),
        ),
      )
      await profile()
      await shot('traveler')
      await dialog.getByRole('button', { name: /Neon Rally/ }).click()
      await shot('consent')
      const save = dialog.getByRole('button', { name: 'Save permissions' })
      assert.equal(await save.isDisabled(), true)
      assert.equal(await dialog.locator('code').innerText(), site)
      assert.equal(await dialog.getByRole('checkbox', { checked: true }).count(), 0)
      await dialog.getByText('Other players will see “Player”.').waitFor()
      for (const box of await dialog.getByRole('checkbox').all()) await box.check()
      await dialog.getByText('Other players will see “Mira”.').waitFor()
      assert.equal(await save.isEnabled(), true)
      await click('Save permissions')
      await frame.waitForFunction(() => adapter.player?.name === 'Mira')
      const ticket = await frame.evaluate(() => adapter.ticket())
      assert.equal(ticket.world, site)
      assert.equal(ticket.issuer, issuer)
      const principal = await gameVerifier(issuer, site)(ticket.token)
      assert.equal(principal.subject, ticket.subject)
      assert.equal(await frame.evaluate(() => sessionStorage.length), 0)
      assert.ok(
        await frame.evaluate(() => Object.keys(window.adapter.player).sort().join(',') === 'color,name'),
      )
      assert.ok(!requests.some((url) => url.includes(ticket.token) || url.includes(wallet.address)))
      await frame.evaluate(async () => {
        await adapter.save({ checkpoints: 5 }, 'test', 0)
        await adapter.collect({ id: 'test', name: 'Race entry', icon: 'flag' })
        await adapter.submit(410, 'sprint')
      })
      const revoked = async () =>
        (await fetch(api + 'v1/player', { headers: { Authorization: 'Bearer ' + ticket.token } })).status
      assert.equal(await revoked(), 200)
      await page.locator('#favorite').click()
      await profile()
      await page.getByText('Account settings', { exact: true }).click()
      await page.getByText('Bookmarks and data', { exact: true }).click()
      await page.getByText('Merge bookmarks', { exact: true }).click()
      await page.getByText('Bookmarks merged.').waitFor()
      const download = page.waitForEvent('download')
      await page.getByText('Download my data', { exact: true }).click()
      const archive = JSON.parse(await readFile(await (await download).path(), 'utf8'))
      assert.equal(archive.player.name, 'Mira')
      assert.equal(archive.player.color, '#55d5b2')
      assert.equal(archive.inventory[0].id, 'test')
      assert.ok(archive.saves.find((s) => s.world === '').data.bookmarks[0].href === rally)
      assert.ok(!JSON.stringify(archive).includes(ticket.token))
      await dialog.getByRole('button', { name: 'Back' }).click()
      await page.getByText('Sign-in methods', { exact: true }).click()
      await click('Link wallet')
      await click('Continue to wallet')
      await page.getByText('Ethereum wallet', { exact: true }).waitFor()
      console.log('linked a test wallet on Base and exported data')
      await page.reload()
      frame = await connected()
      assert.equal((await frame.evaluate(() => adapter.load('test'))).data.checkpoints, 5)
      assert.equal((await frame.evaluate(() => adapter.inventory()))[0].id, 'test')
      assert.equal((await frame.evaluate(() => adapter.scores('sprint'))).find((r) => r.mine).score, 410)
      await profile()
      await dialog.getByRole('button', { name: /Neon Rally/ }).click()
      assert.equal(await save.isDisabled(), true)
      const existing = await dialog.getByRole('checkbox').all()
      assert.equal(await dialog.getByRole('checkbox', { checked: true }).count(), existing.length)
      for (const box of existing) await box.uncheck()
      assert.ok(await save.isHidden())
      assert.ok(await dialog.getByRole('button', { name: 'Cancel' }).isEnabled())
      assert.equal(await revoked(), 200)
      await click('Revoke access')
      await page.getByRole('heading', { name: 'Revoke access?' }).waitFor()
      await click('Keep access')
      assert.equal(await dialog.getByRole('checkbox', { checked: true }).count(), existing.length)
      assert.equal(await revoked(), 200)
      await click('Revoke access')
      await click('Revoke access')
      await frame.waitForFunction(() => adapter.player === null)
      assert.ok(
        await frame.evaluate(() =>
          adapter.ticket().then(
            () => false,
            () => true,
          ),
        ),
      )
      assert.notEqual(await revoked(), 200)
      assert.equal((await frame.evaluate(() => adapter.load('test'))).data, null)
      await profile()
      await page.getByText('Account settings', { exact: true }).click()
      await click('Sign out')
      await dialog.getByRole('heading', { name: 'Sign out of Door?' }).waitFor()
      await click('Sign out')
      await page.locator('#passport:not(.connected)').waitFor()
      await ready()
      await profile()
      await click('Sign in')
      await click('Sign in with a passkey')
      frame = await connected()
      assert.equal(await frame.evaluate(() => adapter.player), null)
      assert.ok((await page.locator('#passport').getAttribute('title')).includes('Mira'))
      await profile()
      await page.getByText('Account settings', { exact: true }).click()
      await click('Sign out')
      await dialog.getByRole('heading', { name: 'Sign out of Door?' }).waitFor()
      await click('Sign out')
      await page.locator('#passport:not(.connected)').waitFor()
      await ready()
      await profile()
      await click('Sign in')
      await click('Use an Ethereum wallet')
      await click('Continue to wallet')
      frame = await connected()
      assert.ok((await page.locator('#passport').getAttribute('title')).includes('Mira'))
      console.log('verified both sign-ins return to the same traveler with access still revoked')
      await profile()
      await page.getByText('Account settings', { exact: true }).click()
      await page.getByText('Bookmarks and data', { exact: true }).click()
      await click('Delete account')
      assert.ok(await dialog.getByRole('button', { name: 'Delete account' }).isDisabled())
      await page.getByLabel('Type DELETE to confirm').fill('DELETE')
      await click('Delete account')
      await page.locator('#passport:not(.connected)').waitFor()
      await ready()
      assert.deepEqual(errors, [])
    } catch (error) {
      console.error((await page.locator('body').innerText()).slice(-450))
      await shot('identity-error')
      throw error
    }
  },
)

test(
  'a mobile guest can review unfamiliar sites and choose an account provider',
  { timeout: 90000 },
  async (t) => {
    const browser = await launch(t)
    const page = await browser.newPage({
      viewport: { width: 320, height: 568 },
      isMobile: true,
      hasTouch: true,
    })
    page.setDefaultTimeout(18000)
    const service = 'https://accounts.example'
    const unlisted = 'https://' + 'longname'.repeat(6) + '.example'
    const traffic = []
    page.on('request', (r) => traffic.push(r.url()))
    await page.route(games[1] + '.well-known/door.json', (route) =>
      route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } }),
    )
    await page.route(service + '/.well-known/door-provider.json', (route) =>
      route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        json: { protocol: 'door-identity/1', issuer: service, client: new URL(client).origin },
      }),
    )

    // Existing guest permissions can outlive the game in the history list.
    // One self-declared name is deliberately the same as a built-in game.
    await page.addInitScript(
      ({ unlisted }) => {
        if (window !== window.top) return
        const history = [{ origin: unlisted, name: 'Neon Rally' }]
        const grants = Array.from({ length: 20 }, (_, i) => ({
          world: 'https://game' + i + '.example',
          scopes: ['profile'],
        }))
        grants.push({ world: unlisted, scopes: ['profile'] })
        localStorage.setItem(
          'door.local.2:guest',
          JSON.stringify({
            name: 'W'.repeat(24),
            color: '#88aaff',
            bag: [],
            history,
            stars: [],
            grants,
          }),
        )
      },
      { unlisted },
    )
    const dialog = page.getByRole('dialog')
    const press = (name) => dialog.getByRole('button', { name, exact: true }).click()
    const fit = async () => {
      assert.ok(
        await dialog.evaluate((el) =>
          [...el.querySelectorAll('*')].every(
            (node) =>
              !node.clientWidth ||
              node instanceof HTMLInputElement ||
              node.scrollWidth <= node.clientWidth + 2,
          ),
        ),
      )
    }
    await page.goto(visit(games[2]))
    await page.locator('#title').getByText('Neon Rally').waitFor()
    await page.locator('#passport').tap()
    await fit()
    await dialog.getByText('Connected games', { exact: true }).tap()
    const search = dialog.getByRole('searchbox')
    await search.fill('Neon Rally')
    await dialog.getByText(new URL(unlisted).host, { exact: true }).waitFor()
    assert.equal(await dialog.locator('.game-icon[data-scene]').count(), 0)
    await fit()
    await dialog.getByText('Neon Rally', { exact: true }).tap()
    assert.equal(await dialog.locator('code').innerText(), unlisted)
    await fit()
    await press('Back')
    assert.equal(await search.inputValue(), 'Neon Rally')
    await search.fill('game19')
    await dialog.getByText('game19.example', { exact: true }).waitFor()
    await press('Back')
    assert.ok(!traffic.some((url) => url.includes('.example') || url.startsWith(api)))
    await press('Create account')
    const display = dialog.getByLabel('Display name')
    await display.fill('Juniper')
    await press('Gold')
    await fit()
    await dialog.getByText('Change', { exact: true }).tap()
    await dialog.getByLabel('Provider URL').fill(service)
    await press('Use this provider')
    await dialog.getByText(service, { exact: true }).waitFor()
    assert.equal(await display.inputValue(), 'Juniper')
    assert.equal(await dialog.getByLabel('Player color', { exact: true }).inputValue(), '#ffcf75')
    assert.equal(await page.evaluate(() => localStorage.getItem('door.provider.1')), service)
    await press('Back')
    await press('Sign in')
    await dialog.getByText(service, { exact: true }).waitFor()
    assert.equal(traffic.filter((url) => url.includes('.example')).length, 1)

    await page.evaluate(() => {
      window.ethereum = {
        request: () =>
          new Promise((_, reject) => {
            window.decline = () => reject({ code: 4001 })
          }),
      }
    })
    await press('Use an Ethereum wallet')
    await press('Continue to wallet')
    await dialog.getByText('Check your wallet for a signature request.').waitFor()
    await page.evaluate(() => window.decline())
    await dialog.getByText('Sign-in canceled.').waitFor()
    assert.ok(await dialog.locator('#panelProgress').isHidden())
    assert.ok(await dialog.getByRole('button', { name: 'Continue to wallet' }).isEnabled())
    await press('Back')

    // Closing during discovery must leave the next dialog usable. The reply
    // can update the chosen provider without pulling us back into sign-in.
    const slow = 'https://slow.example'
    const pending = Promise.withResolvers()
    await page.route(slow + '/.well-known/door-provider.json', (route) => pending.resolve(route))
    await dialog.getByText('Change', { exact: true }).tap()
    await dialog.getByLabel('Provider URL').fill(slow)
    await press('Use this provider')
    const request = await pending.promise
    await dialog.getByText('Checking the account provider…').waitFor()
    await press('Close')
    await page.locator('#bag').tap()
    const keepsakes = dialog.getByRole('heading', { name: 'Your keepsakes' })
    await keepsakes.waitFor()
    await dialog.locator('#panelProgress').waitFor({ state: 'hidden' })
    assert.equal(await dialog.locator('#content').evaluate((node) => node.inert), false)
    await request.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { protocol: 'door-identity/1', issuer: slow, client: new URL(client).origin },
    })
    await page.waitForFunction((issuer) => localStorage.getItem('door.provider.1') === issuer, slow)
    assert.ok(await keepsakes.isVisible())
  },
)

test(
  'revoking sharing in another tab clears the game and the open review',
  { timeout: 125000 },
  async (t) => {
    const browser = await launch(t)
    const context = await browser.newContext({ viewport: { width: 770, height: 600 } })
    context.setDefaultTimeout(18000)
    const wallet = account()
    await context.exposeFunction('testWallet', async ({ method, params }) => {
      if (method === 'eth_requestAccounts') return [wallet.address]
      if (method === 'eth_chainId') return '0x2105'
      assert.equal(method, 'personal_sign')
      return wallet.signMessage({ message: { raw: params[0] } })
    })
    await context.addInitScript(() => {
      window.ethereum = { request: window.testWallet }
    })
    await context.route(games[1] + '.well-known/door.json', (route) =>
      route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } }),
    )
    const rally = games[2]
    await context.route(rally + 'play/race.js', async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()) + '\nwindow.adapter = door;' })
    })
    const [a, b] = await Promise.all([context.newPage(), context.newPage()])
    const dialog = (page) => page.getByRole('dialog')
    const press = (page, name) => dialog(page).getByRole('button', { name, exact: true }).click()
    // The old title remains visible while Door replaces a guest game.
    const ready = async (page) => {
      await page.locator('#loading').waitFor({ state: 'hidden' })
      await page.locator('#title').getByText('Neon Rally').waitFor()
      await page
        .frameLocator('iframe[title="Neon Rally"]')
        .locator('canvas')
        .first()
        .waitFor({ state: 'attached' })
    }
    const play = async (page) => {
      await page.goto(visit(rally))
      await ready(page)
    }
    const review = async (page) => {
      await page.locator('#passport').click()
      await dialog(page).locator('.playing').click()
    }
    const signIn = async (page) => {
      await page.locator('#passport').click()
      await press(page, 'Sign in')
      await press(page, 'Use an Ethereum wallet')
      await press(page, 'Continue to wallet')
      await page.locator('#passport.connected').waitFor()
      await ready(page)
    }
    const run = async (signed) => {
      await review(a)
      await dialog(a).getByLabel('Show my profile').check()
      await press(a, 'Save permissions')
      await dialog(a).waitFor({ state: 'hidden' })
      await play(b)
      if (signed) await signIn(b)
      const frame = b.frames().find((f) => f.url().startsWith(rally + 'play/'))
      await frame.waitForFunction(() => window.adapter?.player?.name)
      await review(b)
      assert.ok(await dialog(b).getByLabel('Show my profile').isChecked())
      await review(a)
      await press(a, 'Revoke access')
      if (signed) await press(a, 'Revoke access')
      await frame.waitForFunction(() => adapter.player === null)
      await dialog(b)
        .getByText(/changed in another tab/)
        .waitFor()
      assert.equal(await dialog(b).getByLabel('Show my profile').isChecked(), false)
      assert.equal(await dialog(b).getByRole('button', { name: 'Save permissions' }).isDisabled(), true)
      await press(b, 'Close')
      await b.locator('#favorite').click()
      await b.reload()
      await ready(b)
      await review(b)
      assert.equal(await dialog(b).getByLabel('Show my profile').isChecked(), false)
      await press(b, 'Close')
    }
    await play(a)
    await run(false)
    await signIn(a)
    await run(true)
    await a.locator('#passport').click()
    await dialog(a).getByText('Account settings').click()
    await dialog(a).getByText('Bookmarks and data').click()
    await press(a, 'Delete account')
    await a.getByLabel('Type DELETE to confirm').fill('DELETE')
    await press(a, 'Delete account')
    await b.locator('#passport:not(.connected)').waitFor()
  },
)
