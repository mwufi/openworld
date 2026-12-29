// A guest earns a coin, creates a Door account, and comes back to it.
// Needs the viewer and player service running. Starts the game itself.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { launch, visit, api, capture } from '../../tests/web.mjs'
import { gameServer } from '../accounts/server.js'
import { sqliteStore } from '../accounts/store.js'

test('stats follow a player from guest to account to a later visit', { timeout: 90000 }, async (t) => {
  const port = Number(process.env.ACCOUNTS_PORT || 8089)
  const world = 'http://localhost:' + port
  const server = gameServer({
    world,
    issuer: new URL(api).origin,
    secret: 'a-test-secret-with-enough-characters',
    store: sqliteStore(),
  })
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())

  const browser = await launch(t)
  const page = await browser.newPage({ viewport: { width: 960, height: 740 } })
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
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
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const dialog = page.getByRole('dialog')
  const hud = (text) => page.frameLocator('iframe').locator('#hud', { hasText: text }).waitFor()
  const shot = (name) => capture && page.screenshot({ path: 'previews/' + name + '.png' })

  await page.goto(visit(world + '/'))
  await hud('0 coins · Guest')
  await page.keyboard.press('e')
  await hud('1 coins · Guest')
  await shot('accounts-guest')

  await page.keyboard.press('v')
  await click('Sign in to Door')
  await click('Create account')
  await page.getByLabel('Display name', { exact: true }).fill('Mira')
  await click('Create passkey')
  // The game's request comes back after sign-in. Nothing is shared until then.
  await dialog.getByRole('checkbox').check()
  await shot('accounts-consent')
  await click('Save permissions')
  await hud('1 coins · Signed in')
  await page.keyboard.press('e')
  await hud('2 coins · Signed in')
  await shot('accounts-signed-in')

  // An expired session renews itself during play.
  const frame = page.frames().find((f) => f.url().startsWith(world))
  await frame.evaluate(() => {
    const real = window.fetch
    window.fetch = (url, options) => {
      if (url !== '/coins') return real(url, options)
      window.fetch = real
      return real(url, { ...options, headers: { Authorization: 'Bearer expired' } })
    }
  })
  await page.keyboard.press('e')
  await hud('3 coins · Signed in')

  // A later visit signs in without asking.
  await page.reload()
  await hud('3 coins · Signed in')
  assert.equal(await dialog.isVisible(), false)

  // Revoking drops to a guest at once. Approving again finds the old stats.
  await page.locator('#passport').click()
  await dialog.locator('.playing').click()
  await click('Revoke access')
  await click('Revoke access')
  await hud('0 coins · Guest')
  await page.locator('#passport').click()
  await dialog.locator('.playing').click()
  await dialog.getByRole('checkbox').check()
  await click('Save permissions')
  await hud('3 coins · Signed in')
  assert.deepEqual(errors, [])
})
