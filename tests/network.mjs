import { test } from 'node:test'
import assert from 'node:assert/strict'
import { launch, client, games, origin, capture } from './web.mjs'
test('one continuous walk through three games on three separate origins', { timeout: 250000 }, async (t) => {
  const browser = await launch(t)
  const page = await browser.newPage({
    viewport: capture ? { width: 1000, height: 640 } : { width: 760, height: 460 },
  })
  const errors = [],
    requests = []
  page.setDefaultTimeout(70000)
  page.on('console', (m) => {
    if (m.type() === 'error' || process.env.VERBOSE) console.log(m.type(), m.text().slice(0, 260))
  })
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log('page error', e.message)
  })
  page.on('request', (req) => requests.push(req.url()))
  const shot = async (name) => {
    console.log(
      name,
      await page.locator('#title').innerText(),
      await page.locator('#destination').innerText(),
      page.url(),
    )
    if (capture) await page.screenshot({ path: 'previews/' + name + '.png' })
  }
  const waitTitle = (title) =>
    page.waitForFunction((title) => document.querySelector('#title').textContent === title, title)
  const see = (title) =>
    page.waitForFunction((title) => document.querySelector('#destination').textContent === title, title)
  const key = page.keyboard
  await page.goto(client)
  try {
    await waitTitle('Sky Garden')
    await see('Azure Coast')
    await page.waitForTimeout(850)
    await shot('sky')
    if (process.env.DOOR_GUEST_ONLY === '1') {
      await key.press('p')
      const dialog = page.getByRole('dialog')
      await dialog.getByText(/This is the guest edition/).waitFor()
      assert.equal(await dialog.getByRole('button', { name: /Sign in|Create account/ }).count(), 0)
      assert.ok(await page.locator('#party').isHidden())
      await key.press('Escape')
    }
    await key.down('w')
    await waitTitle('Azure Coast')
    await key.up('w')
    await page.waitForTimeout(850)
    await shot('azure')
    assert.equal(await page.locator('#count').innerText(), '1')
    await key.press('e')
    await see('Neon Rally')
    await page.waitForFunction(() => document.querySelector('#stats').textContent.includes('ink'))
    await shot('neon-gate')
    await key.down('w')
    await waitTitle('Neon Rally')
    await key.up('w')
    await page.waitForTimeout(1000)
    await shot('race')
    const race = page.frames().find((f) => f.url().startsWith(games[2] + 'play/'))
    const paint = race.locator('#livery')
    assert.equal(await paint.isHidden(), true)
    const permissions = async () => {
      await key.press('p')
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /Neon Rally/ })
        .click()
    }
    const dialog = page.getByRole('dialog')
    await key.press('b')
    await dialog.getByText('Sun star', { exact: true }).waitFor()
    await dialog.getByText('Coastal blueprint', { exact: true }).waitFor()
    await dialog.getByText('Keepsakes from other games are private.').waitFor()
    await shot('collection')
    await dialog.getByText('Review sharing').click()
    await dialog.getByLabel('See all my keepsakes').check()
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    assert.equal(await paint.isHidden(), true)
    await dialog.getByText('Review sharing').click()
    assert.equal(await dialog.getByLabel('See all my keepsakes').isChecked(), false)
    await dialog.getByLabel('See all my keepsakes').check()
    await page.getByRole('button', { name: 'Save permissions' }).click()
    await paint.waitFor({ state: 'visible' })
    await shot('sun-star')
    await key.press('b')
    await dialog.getByText('Can see keepsakes from every game.').waitFor()
    await key.press('Escape')
    await permissions()
    await page.getByRole('button', { name: 'Revoke access' }).click()
    await paint.waitFor({ state: 'hidden' })
    await key.press('i')
    await page.waitForFunction(() => document.querySelector('#fps').textContent.endsWith(' fps'))
    assert.ok(!(await page.locator('#perf').isHidden()))
    await key.press('i')
    await key.press('t')
    await see('Azure Coast')
    await shot('pit')
    await key.down('w')
    await waitTitle('Azure Coast')
    await waitTitle('Sky Garden')
    await key.up('w')
    await shot('homecoming')
    assert.equal(await page.locator('#count').innerText(), '2')
    assert.ok(
      await page.evaluate(() =>
        [...document.querySelectorAll('iframe')].every((f) => f.contentDocument === null),
      ),
    )
    for (const game of games) assert.ok(requests.includes(game + '.well-known/door.json'))
    assert.equal(await page.locator('video').count(), 0)
    assert.ok(
      !requests.some((u) => u.startsWith(origin(process.env.API_PORT || 8084))),
      'guest travel never calls the provider',
    )
    assert.deepEqual(errors, [])
  } catch (err) {
    await shot('failed')
    console.log(await page.locator('body').innerText())
    throw err
  }
})
