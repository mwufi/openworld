import { test } from 'node:test'
import assert from 'node:assert/strict'
import { launch, games, capture, client, api } from './web.mjs'
import { gameVerifier } from '../examples/player-service/examples/verify.js'

test(
  'an ordinary game site can sign in, cancel and return without a game frame',
  { timeout: 90000 },
  async (t) => {
    const browser = await launch(t)
    const page = await browser.newPage({ viewport: { width: 900, height: 680 } })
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
    page.setDefaultTimeout(18000)
    const club = games[2] + 'club/'
    const origin = new URL(club).origin
    const traffic = [],
      tickets = [],
      errors = []
    page.on('request', (req) => {
      traffic.push(req.url())
      if (req.url() === api + 'v1/player') tickets.push(req.headers().authorization.slice(7))
    })
    page.on('pageerror', (e) => errors.push(e.message))
    const press = (name) => page.getByRole('button', { name, exact: true }).click()
    const go = () => press('Continue with Door')
    const atClub = async () => {
      await page.waitForURL(club)
      assert.equal(page.frames().length, 1)
    }
    try {
      await page.goto(club)
      await go()
      await page.waitForURL(client + 'authorize.html?**')
      await page.getByText('Neon Rally', { exact: true }).waitFor()
      assert.equal(await page.locator('#world code').textContent(), origin)
      assert.equal(await page.locator('#allow').isVisible(), false)
      await press('Cancel')
      await atClub()
      await page.getByText('Sign-in canceled.').waitFor()
      assert.equal(tickets.length, 0)
      await go()
      await press('Use an Ethereum wallet')
      assert.equal(await page.locator('#allow').isVisible(), false)
      await press('Continue to wallet')
      await page.getByText(/Open Door in a browser with an Ethereum wallet/).waitFor()
      await press('Back')
      await press('Create account')
      await page.getByLabel('Display name').fill('Zen')
      await press('Sky')
      assert.equal(await page.locator('#allow').isVisible(), false)
      await page.setViewportSize({ width: 320, height: 660 })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      if (capture) await page.screenshot({ path: 'previews/standalone-register.png', fullPage: true })
      await press('Create passkey')
      await page.setViewportSize({ width: 900, height: 680 })
      await page.getByText('Zen', { exact: true }).waitFor()
      assert.equal(
        await page.locator('#approve .avatar').evaluate((el) => el.style.getPropertyValue('--avatar')),
        '#87cbff',
      )
      await page.getByText(origin, { exact: true }).waitFor()
      await page.locator('#allow').waitFor()
      if (capture) await page.screenshot({ path: 'previews/standalone-consent.png' })
      assert.equal(page.frames().length, 1)
      await press('Allow sign-in')
      await atClub()
      await page.getByText(/You’re signed in/).waitFor()
      assert.equal(await page.locator('code').isVisible(), false)
      const play = page.getByRole('link', { name: 'Play Neon Rally in Door' })
      assert.equal(await play.getAttribute('href'), client + '#visit=' + encodeURIComponent(games[2]))
      await page.locator('summary').click()
      const subject = await page.locator('code').innerText()
      const verify = gameVerifier(new URL(api).origin, origin)
      const verified = await verify(tickets[0])
      assert.equal(verified.subject, subject)
      assert.deepEqual(verified.scopes, ['identity'])
      if (capture) await page.screenshot({ path: 'previews/club.png' })
      assert.equal(await page.evaluate(() => sessionStorage.length), 0)
      await page.reload()
      await page.setViewportSize({ width: 320, height: 660 })
      await go()
      await press('Switch account')
      assert.equal(await page.locator('#allow').isVisible(), false)
      assert.equal(await page.locator('#approve').isVisible(), false)
      assert.equal(tickets.length, 1)
      await press('Back to Zen')
      await page.locator('#allow').waitFor()
      await press('Switch account')
      await press('Sign in with a passkey')
      await page.locator('#allow').waitFor()
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      if (capture) await page.screenshot({ path: 'previews/standalone-mobile.png' })
      await press('Allow sign-in')
      await atClub()
      await page.locator('summary').click()
      await page.getByText(subject, { exact: true }).waitFor()
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      assert.equal(tickets.length, 2)
      assert.ok(
        !traffic.some(
          (url) =>
            url.includes('/play/') || url.includes('access_token') || tickets.some((t) => url.includes(t)),
        ),
      )
      await play.click()
      await page.locator('#title').getByText('Neon Rally').waitFor()
      await page.locator('#passport.connected').click()
      const dialog = page.getByRole('dialog')
      await dialog.getByText('Zen', { exact: true }).waitFor()
      await dialog.getByText('Player ID only').waitFor()
      assert.deepEqual(errors, [])
      // Delete just the fresh virtual account created in this test.
      await page.goto(club)
      await go()
      await page.locator('#allow').waitFor()
      await page.evaluate(async () => {
        const { issuer, token } = JSON.parse(sessionStorage.getItem('door.session.1'))
        const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
        const me = await fetch(issuer + '/v1/me', { headers }).then((r) => r.json())
        const result = await fetch(issuer + '/v1/me', {
          method: 'DELETE',
          headers,
          body: JSON.stringify({ confirm: me.id }),
        })
        if (!result.ok) throw Error('Test cleanup failed.')
      })
    } catch (e) {
      console.log(await page.locator('body').innerText(), errors)
      throw e
    }
  },
)
