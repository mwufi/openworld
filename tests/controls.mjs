// Mouse and action controls from docs/proposals/controls.md, tested in a real
// browser. Tiny games record every message, so nothing here needs an example.
// DOOR_VIEWER builds the viewer from another checkout, for example an older one.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { launch, origin } from './web.mjs'

const fire = { id: 'fire', label: 'Fire', bind: 'primary' }
const aim = { id: 'aim', label: 'Aim', bind: 'secondary' }
const reload = { id: 'reload', label: 'Reload', bind: 'KeyR' }
const lock = { pointer: 'lock', actions: [fire, aim, reload] }
const cursor = { pointer: 'cursor', actions: [fire] }

// `sdk` games go through sdk/door.js. The others speak the raw protocol.
const games = {
  legacy: {},
  lock: { controls: lock },
  cursor: { controls: cursor },
  pointing: { controls: { pointer: 'cursor', actions: [fire, aim] } },
  messy: {
    controls: {
      pointer: 'gyroscope',
      actions: [
        fire,
        { id: 'profile', label: 'Profile', bind: 'KeyP' },
        { id: 'walk', label: 'Walk', bind: 'KeyW' },
        { id: 'fire', label: 'Again', bind: 'KeyG' },
        { id: 'not an id', label: 'Bad', bind: 'KeyX' },
        null,
        { id: 'swap', label: 'Swap', bind: 'KeyQ' },
      ],
    },
  },
  many: {
    controls: {
      pointer: 'drag',
      actions: Array.from({ length: 9 }, (_, i) => ({
        id: 'slot' + (i + 1),
        label: 'Slot ' + (i + 1),
        bind: 'Digit' + (i + 1),
      })),
    },
  },
  puzzle: {
    controls: {
      actions: [
        { id: 'left', label: 'Left', bind: 'ArrowLeft' },
        { id: 'up', label: 'Up', bind: 'ArrowUp' },
        { id: 'drop', label: 'Drop', bind: 'Space' },
      ],
    },
  },
  toLock: { controls: lock, exit: 'lock' },
  toCursor: { controls: lock, exit: 'cursor' },
  toLegacy: { controls: lock, exit: 'legacy' },
  sdk: { sdk: true, controls: lock },
}

const inputKeys = [
  'action',
  'forward',
  'fov',
  'inspect',
  'lift',
  'occluded',
  'paused',
  'pitch',
  'side',
  'type',
  'visit',
  'yaw',
]
const activateKeys = ['bag', 'doors', 'player', 'pose', 'reset', 'type', 'visit']
const previewKeys = ['bounds', 'paused', 'pose', 'type', 'visit']

// Both runtimes walk along z towards the exit at z=8.
function rawGame({ controls }) {
  const log = (window.log = [])
  let port, visit, pose, open, counts
  window.ask = (controls) => port.postMessage({ type: 'frame', visit, pose, active: true, controls })
  addEventListener('message', (e) => {
    if (port || e.data?.type !== 'connect') return
    port = e.ports[0]
    port.onmessage = ({ data: m }) => {
      // Turn the counts into a list of new presses, as a game would.
      if (m.type === 'activate') counts = {}
      if (m.presses) {
        m.pressed = Object.keys(m.presses).filter((id) => m.presses[id] > (counts[id] || 0))
        Object.assign(counts, m.presses)
      }
      log.push(m)
      visit = m.visit
      if (m.type === 'activate') open = []
      if (m.type === 'doors') open = m.open
      if (m.pose) pose = m.pose
      if (m.type === 'preview') port.postMessage({ type: 'frame', visit, pose, active: false })
      if (m.type !== 'input') return
      Object.assign(pose, { yaw: m.yaw, pitch: m.pitch, fov: m.fov })
      pose.z = Math.max(0.2, pose.z - 0.05 * Math.cos(m.yaw) * m.forward)
      if (!open.includes('exit')) pose.z = Math.min(7.8, pose.z)
      port.postMessage({ type: 'frame', visit, pose, active: true })
      if (pose.z >= 8) port.postMessage({ type: 'cross', door: 'exit', visit, pose })
    }
    const ready = { type: 'ready', protocol: 'doorway/2', engine: 'Raw' }
    port.postMessage(controls ? { ...ready, controls } : ready)
  })
}
function sdkGame({ controls }, createDoor) {
  const door = (window.door = createDoor())
  const log = (window.log = [])
  if (new URLSearchParams(location.search).has('early')) door.setControls(controls)
  door.ready({ engine: 'SDK', controls })
  requestAnimationFrame(function frame() {
    requestAnimationFrame(frame)
    if (!door.visible) return
    const { active, pointer, action } = door
    log.push({
      active,
      action,
      pointer: pointer && { ...pointer },
      controls: door.controls && structuredClone(door.controls),
      held: door.held('fire'),
      pressed: door.pressed('fire'),
      again: door.pressed('fire'),
    })
    door.action = false
    door.present({ ...door.pose })
  })
}
function gamePage(game) {
  const config = JSON.stringify(game)
  const code = game.sdk
    ? `import { createDoor } from '/sdk/door.js'\n(${sdkGame})(${config}, createDoor)`
    : `(${rawGame})(${config})`
  return `<!doctype html><title>Game</title><body style="background:#357"><script type="module">${code}</script>`
}
function manifest(name, base) {
  const { exit } = games[name]
  return {
    protocol: 'doorway/2',
    name,
    runtime: './play/',
    start: { z: 4, yaw: Math.PI },
    doors: [{ id: 'in' }, { id: 'exit', z: 8, yaw: Math.PI, ...(exit && { href: base + exit + '/#in' }) }],
  }
}

let viewer, world
const servers = []
async function serve(answer) {
  const server = createServer(async (req, res) => {
    const reply = await answer(new URL(req.url, 'http://localhost').pathname).catch(() => null)
    if (!reply) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': reply[0] + '; charset=utf-8', 'Access-Control-Allow-Origin': '*' })
    res.end(reply[1])
  }).listen(0, '127.0.0.1')
  servers.push(server)
  await once(server, 'listening')
  return origin(server.address().port)
}
before(async () => {
  world = await serve(async (path) => {
    if (/^\/sdk\/\w+\.js$/.test(path))
      return ['text/javascript', await readFile(new URL('..' + path, import.meta.url))]
    const [, name, file] = path.match(/^\/(\w+)\/(.*)$/) || []
    if (!Object.hasOwn(games, name)) return
    if (file === '.well-known/door.json') return ['application/json', JSON.stringify(manifest(name, world))]
    if (file === 'play/') return ['text/html', gamePage(games[name])]
  })
  const { output } = await build({
    root: process.env.DOOR_VIEWER || fileURLToPath(new URL('../browser', import.meta.url)),
    configFile: false,
    publicDir: false,
    base: './',
    logLevel: 'error',
    build: { write: false },
  })
  const files = new Map(output.map((f) => ['/' + f.fileName, f.code ?? f.source]))
  viewer = await serve(async (path) => {
    if (path === '/client.json') {
      const settings = { client: viewer, api: null, site: false, home: world + 'legacy/', worlds: [] }
      return ['application/json', JSON.stringify(settings)]
    }
    if (path === '/before') return ['text/html', '<!doctype html><title>Earlier viewer</title><body>']
    const name = path === '/' ? '/index.html' : path
    const type = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' }
    if (files.has(name)) return [type[name.split('.').pop()] || 'font/woff2', files.get(name)]
  })
})
after(() => {
  for (const server of servers) {
    server.closeAllConnections()
    server.close()
  }
})

async function open(t, name, options = {}) {
  const browser = await launch(t, { webgl: false })
  const page = await browser.newPage({ viewport: { width: 800, height: 600 }, ...options })
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(viewer + '#visit=' + encodeURIComponent(world + name + '/'))
  await arrive(page, name)
  return { page, game: frame(page, name), errors }
}
const arrive = (page, name) =>
  page.waitForFunction(
    (name) =>
      document.querySelector('#title').textContent === name && document.querySelector('#loading').hidden,
    name,
  )
const frame = (page, name) => page.frames().find((f) => f.url() === world + name + '/play/')
const mark = (game) => game.evaluate(() => window.log.length)
const messages = (game, from = 0) => game.evaluate((from) => window.log.slice(from), from)
// The next `count` inputs after `from`, or after now.
async function inputs(game, count = 4, from) {
  from ??= await mark(game)
  await game.waitForFunction(
    ([from, count]) => window.log.slice(from).filter((m) => m.type === 'input').length >= count,
    [from, count],
  )
  return (await messages(game, from)).filter((m) => m.type === 'input')
}
// Wait until the game hears about a change, instead of guessing at a delay.
const hears = (game, id, on = true) =>
  game.waitForFunction(([id, on]) => window.log.at(-1)?.held?.includes(id) === on, [id, on])
const locked = (page) => page.evaluate(() => !!document.pointerLockElement)
const waitLock = (page, on = true) => page.waitForFunction((on) => !!document.pointerLockElement === on, on)
const presses = (list, id) => list.flatMap((m) => m.pressed).filter((x) => x === id).length
const keys = (m) => Object.keys(m).sort()
const close = (a, b, message) => assert.ok(Math.abs(a - b) < 0.01, message + ': ' + a + ' vs ' + b)
async function captureMouse(page) {
  await page.mouse.click(400, 300)
  await waitLock(page)
}

test('an existing game gets the same messages, drag to look and shortcuts as before', async (t) => {
  const { page, game, errors } = await open(t, 'legacy')
  const { mouse, keyboard } = page
  assert.equal(await page.locator('#capture:visible').count(), 0)
  assert.equal(await page.locator('#actions button:visible').count(), 0)
  await mouse.move(400, 300)
  await inputs(game)
  let from = await mark(game)
  await mouse.move(450, 330)
  const idle = await inputs(game, 4, from)
  assert.equal(new Set(idle.map((m) => m.yaw)).size, 1, 'moving without a button must not look')
  await mouse.down()
  await mouse.move(550, 360, { steps: 4 })
  await mouse.up()
  const looked = (await inputs(game)).at(-1)
  // 3.2 radians across the width, exactly as on main.
  close(looked.yaw, Math.atan2(Math.sin(idle[0].yaw - 0.4), Math.cos(idle[0].yaw - 0.4)), 'yaw')
  close(looked.pitch, idle[0].pitch - 0.12, 'pitch')
  assert.equal(await locked(page), false)
  await mouse.click(400, 300, { button: 'right' })
  from = await mark(game)
  await keyboard.press('e')
  assert.equal((await inputs(game, 4, from)).filter((m) => m.action).length, 1)
  from = await mark(game)
  await keyboard.press('r')
  await game.waitForFunction(
    (from) => window.log.slice(from).some((m) => m.type === 'activate' && m.reset),
    from,
  )
  await inputs(game)
  await keyboard.press('l')
  await page.locator('#panel[open]').waitFor()
  assert.ok((await inputs(game)).at(-1).paused)
  const all = await messages(game)
  for (const m of all) {
    if (m.type === 'input') assert.deepEqual(keys(m), inputKeys)
    if (m.type === 'activate') assert.deepEqual(keys(m), activateKeys)
  }
  assert.deepEqual(errors, [])
})

test('lock mode captures the mouse, looks freely and reports named actions', async (t) => {
  const { page, game, errors } = await open(t, 'lock')
  const { mouse, keyboard } = page
  assert.deepEqual((await inputs(game))[0].controls, { pointer: 'lock', actions: ['fire', 'aim', 'reload'] })
  await page.locator('#capture').waitFor()

  let from = await mark(game)
  await captureMouse(page)
  const first = await inputs(game, 6, from)
  assert.ok(
    first.every((m) => !m.held.length && !m.pressed.length),
    'the capturing click is not an action',
  )
  assert.deepEqual(first.at(-1).pointer, { x: 0.5, y: 0.5, locked: true })
  await page.locator('#capture').waitFor({ state: 'hidden' })

  const still = (await inputs(game)).at(-1)
  await mouse.move(440, 330, { steps: 4 })
  const looked = (await inputs(game)).at(-1)
  assert.ok(Math.sin(looked.yaw - still.yaw) < -0.01, 'moving right turns right without a button')
  assert.ok(looked.pitch < still.pitch - 0.01, 'moving down looks down')

  from = await mark(game)
  await mouse.down()
  await hears(game, 'fire')
  const holding = await inputs(game, 6)
  assert.ok(holding.every((m) => m.held.includes('fire') && !m.held.includes('aim')))
  await mouse.move(400, 300, { steps: 4 })
  const swung = await inputs(game)
  assert.ok(Math.sin(swung.at(-1).yaw - looked.yaw) > 0.01, 'look while firing')
  await mouse.down({ button: 'right' })
  await hears(game, 'aim')
  assert.ok((await inputs(game)).every((m) => m.held.includes('fire') && m.held.includes('aim')))
  await mouse.up()
  await hears(game, 'fire', false)
  assert.ok(
    (await inputs(game)).every((m) => m.held.join() === 'aim'),
    'aim outlives the trigger',
  )
  await mouse.up({ button: 'right' })
  await hears(game, 'aim', false)
  const burst = await inputs(game, 1, from)
  assert.equal(presses(burst, 'fire'), 1, 'holding is one press')
  assert.equal(presses(burst, 'aim'), 1)

  from = await mark(game)
  await mouse.click(400, 300)
  assert.equal(presses(await inputs(game, 5, from), 'fire'), 1, 'a quick click is not lost')

  from = await mark(game)
  await keyboard.press('r')
  assert.equal(presses(await inputs(game, 5, from), 'reload'), 1)
  // Down and up inside one task, so no input message can fall between them.
  from = await mark(game)
  await page.evaluate(() => {
    const init = { code: 'KeyR', key: 'r', bubbles: true, cancelable: true }
    for (const type of ['keydown', 'keyup']) document.body.dispatchEvent(new KeyboardEvent(type, init))
  })
  const tap = await inputs(game, 5, from)
  assert.equal(presses(tap, 'reload'), 1, 'a press shorter than a frame is not lost')
  assert.ok(tap.every((m) => !m.held.includes('reload')))
  await keyboard.down('r')
  await hears(game, 'reload')
  await keyboard.up('r')
  await hears(game, 'reload', false)
  assert.equal((await messages(game)).filter((m) => m.type === 'activate').length, 1, 'R did not restart')

  await mouse.down()
  await hears(game, 'fire')
  await keyboard.press('l')
  await page.locator('#panel[open]').waitFor()
  await waitLock(page, false)
  assert.ok((await inputs(game)).every((m) => m.paused && !m.held.length && !m.pressed.length))
  await page.locator('#close').evaluate((b) => b.click())
  await page.locator('#panel').waitFor({ state: 'hidden' })
  assert.ok(
    (await inputs(game)).every((m) => !m.held.length && !m.pressed.length),
    'held stays released',
  )
  await mouse.up()
  await page.locator('#capture').waitFor()
  assert.deepEqual(errors, [])
})

test('cursor mode reports where the mouse is and looks with the right button', async (t) => {
  const { page, game, errors } = await open(t, 'cursor')
  const { mouse } = page
  for (const [x, y] of [
    [200, 450],
    [600, 150],
  ]) {
    await mouse.move(x, y)
    const { pointer } = (await inputs(game)).at(-1)
    close(pointer.x, x / 800, 'x')
    close(pointer.y, y / 600, 'y')
    assert.equal(pointer.locked, false)
  }
  const before = (await inputs(game)).at(-1)
  let from = await mark(game)
  await mouse.down()
  await hears(game, 'fire')
  await mouse.move(500, 200, { steps: 4 })
  const drag = (await inputs(game)).at(-1)
  assert.ok(drag.held.includes('fire'))
  close(drag.pointer.x, 500 / 800, 'the cursor follows a drag')
  assert.equal(drag.yaw, before.yaw, 'the primary button does not look')
  await mouse.up()
  await hears(game, 'fire', false)
  assert.equal(presses(await inputs(game, 1, from), 'fire'), 1)
  assert.equal(await locked(page), false)
  from = await mark(game)
  await mouse.down({ button: 'right' })
  await mouse.move(600, 250, { steps: 4 })
  await mouse.up({ button: 'right' })
  const right = await inputs(game, 4, from)
  assert.ok(Math.sin(right.at(-1).yaw - before.yaw) < -0.1, 'the right button looks')
  assert.ok(right.every((m) => !m.held.length && !m.pressed.length))
  assert.deepEqual(errors, [])
})

test('a cursor game that binds the right button gets it as an action instead of a look', async (t) => {
  const { page, game } = await open(t, 'pointing')
  await page.mouse.move(400, 300)
  const before = (await inputs(game)).at(-1)
  await page.mouse.down({ button: 'right' })
  await hears(game, 'aim')
  await page.mouse.move(500, 350, { steps: 4 })
  assert.equal((await inputs(game)).at(-1).yaw, before.yaw)
  await page.mouse.up({ button: 'right' })
  await hears(game, 'aim', false)
})

test('a game can switch modes during a visit and hears what it was granted', async (t) => {
  const { page, game, errors } = await open(t, 'lock')
  const request = async (controls) => {
    const from = await mark(game)
    await game.evaluate((controls) => window.ask(controls), controls)
    await game.waitForFunction(
      ([from, ids]) => window.log.slice(from).some((m) => m.controls?.actions.join() === ids),
      [from, controls.actions.map((a) => a.id).join()],
    )
    return (await inputs(game)).at(-1).controls
  }
  await captureMouse(page)
  await page.mouse.down()
  await hears(game, 'fire')
  const map = { pointer: 'cursor', actions: [{ id: 'place', label: 'Place', bind: 'primary' }] }
  assert.deepEqual(await request(map), { pointer: 'cursor', actions: ['place'] })
  await waitLock(page, false)
  await page.mouse.up()
  assert.ok((await inputs(game)).every((m) => !m.held.includes('fire')))
  await page.mouse.move(200, 300)
  close((await inputs(game)).at(-1).pointer.x, 0.25, 'x')
  const from = await mark(game)
  await page.mouse.click(200, 300)
  const clicked = await inputs(game, 4, from)
  assert.equal(presses(clicked, 'place'), 1)
  assert.equal(presses(clicked, 'fire'), 0)
  assert.deepEqual(await request(lock), { pointer: 'lock', actions: ['fire', 'aim', 'reload'] })
  await captureMouse(page)
  await page.mouse.down()
  await hears(game, 'fire')
  await page.mouse.up()
  assert.deepEqual(errors, [])
})

test('requests the viewer cannot support are dropped without stopping the game', async (t) => {
  const { page, game, errors } = await open(t, 'messy')
  const { controls } = (await inputs(game))[0]
  assert.deepEqual(controls, { pointer: 'drag', actions: ['fire', 'swap'] })
  let from = await mark(game)
  for (const key of ['g', 'x', 'q']) await page.keyboard.press(key)
  const got = (await inputs(game, 4, from)).flatMap((m) => m.pressed)
  assert.deepEqual(got, ['swap'])
  // Reserved keys still work, and so does R when the game does not bind it.
  from = await mark(game)
  await page.keyboard.press('r')
  await game.waitForFunction((from) => window.log.slice(from).some((m) => m.type === 'activate'), from)
  await page.keyboard.press('p')
  await page.locator('#panel[open]').waitFor()
  assert.deepEqual(errors, [])
})

test('a ninth action is dropped', async (t) => {
  const { game } = await open(t, 'many')
  const { controls } = (await inputs(game))[0]
  assert.deepEqual(
    controls.actions,
    Array.from({ length: 8 }, (_, i) => 'slot' + (i + 1)),
  )
})

test('a game can take the arrow keys and Space, and a very short tap still moves', async (t) => {
  const { page, game } = await open(t, 'puzzle')
  const tap = (code) =>
    page.evaluate((code) => {
      const init = { code, bubbles: true, cancelable: true }
      for (const type of ['keydown', 'keyup']) document.body.dispatchEvent(new KeyboardEvent(type, init))
    }, code)
  const before = (await inputs(game)).at(-1)
  let from = await mark(game)
  for (const code of ['ArrowLeft', 'ArrowUp', 'Space']) await tap(code)
  let heard = await inputs(game, 4, from)
  assert.deepEqual(heard.flatMap((m) => m.pressed).sort(), ['drop', 'left', 'up'])
  assert.ok(heard.every((m) => m.forward === 0 && m.lift === 0 && m.yaw === before.yaw))
  from = await mark(game)
  await tap('KeyW')
  heard = await inputs(game, 4, from)
  assert.equal(heard.filter((m) => m.forward === 1).length, 1)
  // The one fallback action gives way to the named ones.
  from = await mark(game)
  await page.keyboard.press('e')
  assert.ok((await inputs(game, 4, from)).every((m) => !m.action))
})

for (const [from, to] of [
  ['toLock', 'lock'],
  ['toCursor', 'cursor'],
  ['toLegacy', 'legacy'],
])
  test('holding fire through a door into a ' + to + ' game never fires there', async (t) => {
    const { page, game, errors } = await open(t, from)
    await captureMouse(page)
    await page.mouse.down()
    await hears(game, 'fire')
    await page.waitForFunction((to) => document.querySelector('#destination').textContent === to, to)
    await page.keyboard.down('w')
    await arrive(page, to)
    const next = frame(page, to)
    await inputs(next, 8, 0)
    await page.keyboard.up('w')
    const all = await messages(next)
    const entered = all.findIndex((m) => m.type === 'activate')
    const previews = all.slice(0, entered)
    assert.ok(previews.length > 3, 'the door showed a live preview')
    for (const m of previews) {
      if (m.type === 'preview') assert.deepEqual(keys(m), previewKeys)
      assert.ok(!('controls' in m) && !('held' in m) && !('pointer' in m))
    }
    const visited = all.filter((m) => m.type === 'input')
    if (to === 'legacy') {
      await waitLock(page, false)
      assert.deepEqual(keys(all[entered]), activateKeys)
      for (const m of visited) assert.deepEqual(keys(m), inputKeys)
    } else {
      assert.ok(visited.every((m) => !m.held.length && !m.pressed.length))
      if (to === 'cursor') await waitLock(page, false)
      await page.mouse.up()
      assert.ok((await inputs(next)).every((m) => !m.held.length && !m.pressed.length))
      if (!(await locked(page)) && to === 'lock') await captureMouse(page)
      const start = await mark(next)
      await page.mouse.down()
      await hears(next, 'fire')
      assert.equal(presses(await inputs(next, 1, start), 'fire'), 1, 'a new press works')
      await page.mouse.up()
    }
    assert.notEqual((await messages(game)).at(-1).type, 'input', 'the previous game hears nothing')
    assert.deepEqual(errors, [])
  })

test('the SDK exposes the grant, held actions and one-shot presses', async (t) => {
  const { page, game, errors } = await open(t, 'sdk')
  const active = () => messages(game).then((log) => log.filter((m) => m.active))
  await game.waitForFunction(() => window.log.at(-1)?.controls)
  assert.deepEqual((await active()).at(-1).controls, {
    pointer: 'lock',
    actions: ['fire', 'aim', 'reload'],
  })
  await captureMouse(page)
  await game.waitForFunction(() => window.log.at(-1).pointer?.locked)
  await page.mouse.down()
  await game.waitForFunction(() => window.log.slice(-4).every((m) => m.held))
  await page.mouse.up()
  await game.waitForFunction(() => !window.log.at(-1).held)
  await page.mouse.click(400, 300)
  await game.waitForFunction(() => window.log.filter((m) => m.pressed).length === 2)
  assert.ok(
    (await active()).every((m) => !m.again),
    'a press reads true once',
  )
  await game.evaluate((controls) => window.door.setControls(controls), cursor)
  await game.waitForFunction(() => window.door.controls?.pointer === 'cursor')
  await waitLock(page, false)
  await page.mouse.move(200, 150)
  await game.waitForFunction(() => Math.abs(window.door.pointer?.x - 0.25) < 0.01)
  assert.deepEqual(errors, [])
})

test('on a touch screen every action is a labelled button that can be held', async (t) => {
  const { page, game, errors } = await open(t, 'lock', {
    viewport: { width: 390, height: 760 },
    hasTouch: true,
    isMobile: true,
  })
  const labels = { fire: 'Fire', aim: 'Aim', reload: 'Reload' }
  for (const [id, label] of Object.entries(labels)) {
    const button = page.locator('#actions button[data-action="' + id + '"]')
    await button.waitFor()
    assert.match(await button.innerText(), new RegExp(label, 'i'))
    assert.ok(
      await button.evaluate((b) => {
        const r = b.getBoundingClientRect()
        return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }),
      label + ' can be reached',
    )
  }
  const box = await page.locator('#actions button[data-action="fire"]').boundingBox()
  const thumb = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const from = await mark(game)
  await touch('touchStart', thumb)
  await hears(game, 'fire')
  const before = (await inputs(game)).at(-1)
  assert.ok((await inputs(game)).every((m) => m.held.join() === 'fire'))
  // Aim with the other hand without letting go of the trigger.
  await touch('touchStart', thumb, { x: 200, y: 300, id: 2 })
  for (const x of [220, 240, 260]) await touch('touchMove', thumb, { x, y: 300, id: 2 })
  const looked = (await inputs(game)).at(-1)
  assert.ok(looked.held.includes('fire'))
  assert.ok(Math.sin(looked.yaw - before.yaw) < -0.1, 'drag to look')
  await touch('touchEnd')
  await hears(game, 'fire', false)
  assert.equal(presses(await inputs(game, 1, from), 'fire'), 1)
  const tap = await mark(game)
  await page.touchscreen.tap(200, 300)
  assert.ok(
    (await inputs(game, 5, tap)).every((m) => !m.pressed.length),
    'touching the world only looks',
  )
  assert.equal(await locked(page), false)
  assert.deepEqual(errors, [])
})

test('in cursor mode a finger points and presses', async (t) => {
  const { page, game } = await open(t, 'cursor', {
    viewport: { width: 390, height: 760 },
    hasTouch: true,
    isMobile: true,
  })
  const from = await mark(game)
  await page.touchscreen.tap(195, 304)
  const list = await inputs(game, 5, from)
  assert.equal(presses(list, 'fire'), 1)
  const { pointer } = list.find((m) => m.pressed.includes('fire'))
  close(pointer.x, 0.5, 'x')
  close(pointer.y, 0.4, 'y')
})

test('a game that asks for controls still plays in a viewer that has never heard of them', async (t) => {
  const browser = await launch(t, { webgl: false })
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  await page.goto(viewer + 'before')
  // Today's viewer, by hand. It rejects a game whose first message isn't ready.
  await page.evaluate((src) => {
    const pose = { x: 0, y: 1.6, z: 4, yaw: 1, pitch: 0, fov: 62 }
    const heard = (window.heard = [])
    const el = document.createElement('iframe')
    el.referrerPolicy = 'origin'
    el.sandbox = 'allow-scripts allow-same-origin'
    el.src = src
    el.onload = () => {
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = ({ data }) => {
        heard.push(data)
        if (heard.length > 1) return
        const visitor = { player: null, bag: [], doors: [], reset: false }
        port1.postMessage({ type: 'activate', visit: 1, pose, ...visitor })
        let action = true
        setInterval(() => {
          const axes = { forward: 0, side: 0, lift: 0, yaw: 2, pitch: 0, fov: 62 }
          const flags = { paused: false, occluded: false, inspect: false, action }
          port1.postMessage({ type: 'input', visit: 1, ...axes, ...flags })
          action = false
        }, 16)
      }
      el.contentWindow.postMessage({ type: 'connect', protocol: 'doorway/2' }, new URL(src).origin, [port2])
    }
    document.body.append(el)
  }, world + 'sdk/play/?early')
  await page.waitForFunction(() => window.heard.filter((m) => m.type === 'frame').length > 5)
  const heard = await page.evaluate(() => window.heard)
  assert.equal(heard[0].type, 'ready')
  assert.equal(heard[0].protocol, 'doorway/2')
  assert.equal(heard.at(-1).pose.yaw, 2)
  const game = page.frames().find((f) => f.url().startsWith(world))
  await game.waitForFunction(() => window.log.some((m) => m.action))
  assert.equal(await game.evaluate(() => window.door.controls), null)
  for (const m of await messages(game)) {
    assert.equal(m.controls, null)
    assert.equal(m.pointer, null)
    assert.equal(m.held || m.pressed, false)
  }
  // Asking again is harmless, and the game keeps drawing.
  await game.evaluate((controls) => window.door.setControls(controls), cursor)
  const frames = await page.evaluate(() => window.heard.length)
  await page.waitForFunction((n) => window.heard.length > n + 5, frames)
  assert.equal(await game.evaluate(() => window.door.controls), null)
})
