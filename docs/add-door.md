# Add Door to your game

This page is everything you, or your coding agent, need to let players walk into a web game from other games and back out. You add no dependencies. You add one JSON file, paste about 50 lines of JavaScript and write four functions that connect it to your game. In our tests with small games, those four took 50 to 90 lines. In [four larger games by other people](https://github.com/mwufi/openworld/blob/main/docs/outside-games.md) they took 90 to 175. A 3D game needs the least. A 2D game or a raycaster needs a 3D view as well. Your game keeps working on its own page exactly as before.

**Handing this to a coding agent?** Paste this:

> Add Door to this game by following https://raw.githubusercontent.com/mwufi/openworld/main/docs/add-door.md. Don't add any dependencies. Keep the game working on its own page. Finish by running the check in step 5, look at the two pictures it saves, and show me its output.

## How it works

A page called the viewer loads your game and another game in two iframes. Each game draws itself. The viewer tells each one where the camera is, so the views line up at a doorway.

| The viewer | Your game |
| --- | --- |
| Reads the keyboard, mouse and touch | Moves the player |
| Turns the camera | Draws from the camera it is given |
| Notices when a player walks through a door | Handles collision, rules and everything else |

Your game must run in a browser. It can use any engine or none.

Your game is in **Door mode** once a viewer connects. Make every change below only in Door mode, so your own page doesn't change. If you find a bug that also affects your own page, such as a crash when there is no save, fix it for both.

## 1. Choose where your door goes

A door is an open archway, 3.6 m wide and 4.9 m tall. Players arrive through it and leave through it. Start with one.

Door measures in **meters, with Y up**. If your game uses other units or axes, see [Convert units and axes](#convert-units-and-axes). Pick a scale where the archway fits. If your ceilings are lower than 4.9 m, raise the wall around the door.

`x`, `y`, `z` is the center of the doorway **on the floor**. `yaw` is the direction the door faces, which is the side a player walks on:

| The walkable side is towards | Door `yaw` |
| --- | --- |
| +Z | `0` |
| +X | `1.5708` |
| −Z | `3.1416` |
| −X | `-1.5708` |

For example, a door in the wall at the far −Z end of a room faces +Z, so its `yaw` is 0. The middle of an outer wall or the edge of the map works well.

In Door mode:

- **Cut the opening out of the wall and its collider.** Put the door at the middle of the wall's thickness. The player's eye must be able to move at least 1 m past the door, so let them stand there even if there is no floor.
- **Keep them in line with the opening while they are past it.** Limit their sideways distance from the middle of the door to 1.4 m, instead of pushing them back into the map. The same goes for a map edge that is only a limit on coordinates.
- **Draw a frame around it** so players can find it. Keep the frame outside the 3.6 × 4.9 m opening. It can be solid. Make it about 0.2 m deep, because a deep frame or wall shows at the edge when someone looks in at an angle. If it has to be deeper, put the door near the side players walk on, or skip drawing the frame while nobody is playing.
- **Leave the opening empty.** The viewer covers it with the other game. It also covers anything of yours that stands in front of the opening, so choose a spot with a clear view. To let your own objects pass in front, [cut a hole for it](#let-your-objects-pass-in-front).

## 2. Publish door.json

Serve this file at `.well-known/door.json`, next to your game's `index.html`. For a game at `https://you.example/game/` that is `https://you.example/game/.well-known/door.json`.

```json
{
  "protocol": "doorway/2",
  "name": "My game",
  "start": { "x": 0, "y": 1.6, "z": 4, "yaw": 0 },
  "doors": [{ "id": "front", "x": 0, "y": 0, "z": 0, "yaw": 0 }]
}
```

- `start` is the camera for a player who opens your game directly in a viewer. `y` is the height of the eye, so use your floor's height plus 1.6. Its `yaw` is where the player **looks**: 0 looks towards −Z and 3.1416 towards +Z.
- `id` is the door's name in links, as in `https://you.example/game/#front`. Start it with a letter and use only letters, digits, `-` and `_`.
- If you build with Vite, put the file in `public/.well-known/`.
- If the game runs on a different page from `index.html`, add `"runtime": "./play/"` with its path.

This door has no `href`, so it leads back to wherever the visitor came from. Later you can add a second door that leads to a game you choose, such as `{ "id": "race", "x": 0, "y": 0, "z": 8, "yaw": 3.1416, "href": "https://door-rally.go-tools.workers.dev/#start" }`. Build an archway for it too.

## 3. Add the code

Paste this function anywhere in your game, unchanged. In TypeScript, put it in its own file with `// @ts-nocheck` at the top and `export` in front.

```js
// Door, https://github.com/mwufi/openworld (doorway/2, MIT)
function connectDoor({ start, place, move, draw }) {
  let port = null
  let visit = 0
  let pose = null // The camera to draw, or null while nobody is looking
  let active = false // True while the player is in this game
  let input = null
  let last = 0

  window.addEventListener('message', async (event) => {
    if (port || event.source !== window.parent) return
    if (event.data?.type !== 'connect' || event.data.protocol !== 'doorway/2') return
    port = event.ports[0]
    port.onmessage = ({ data }) => receive(data)
    const labels = await start()
    port.postMessage({ ...labels, type: 'ready', protocol: 'doorway/2' })
    requestAnimationFrame(frame)
  })

  function receive(m) {
    visit = m.visit ?? visit
    if (m.type === 'preview' || m.type === 'activate') {
      pose = m.pose
      active = m.type === 'activate'
      input = null
      if (active) place(pose)
    } else if (m.type === 'input') {
      input = { ...m, action: m.action || input?.action }
    } else if (m.type === 'suspend') {
      pose = null
      active = false
    }
  }

  function frame(now) {
    requestAnimationFrame(frame)
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    if (!pose) return
    if (active && input) {
      const { yaw, pitch, fov } = input
      const eye = input.paused ? pose : move(input, dt)
      pose = { x: eye.x, y: eye.y, z: eye.z, yaw, pitch, fov }
      input.action = false
    }
    draw(pose, active)
    port.postMessage({ type: 'frame', visit, pose })
  }
}
```

Then call it once **while the page loads**, not from a click or a start button. It does nothing until a viewer connects. Write your four functions inside the call, so they can't replace a `draw` or `move` your game already has.

```js
let inDoor = false // In your own frame loop, add: if (inDoor) return

connectDoor({
  async start() {
    inDoor = true
    // Hide menus, open the doorway, wait for assets
    return { action: 'Jump' } // What E does. The viewer hides E without it.
  },
  place(pose) {
    // Put the player's eye at pose.x, pose.y, pose.z
  },
  move(input, dt) {
    // Run one step of the game
    return { x: player.x, y: player.y + 1.6, z: player.z }
  },
  draw(pose, active) {
    // Set the camera from pose and draw
  },
})
```

What each one does:

| Function | What it does |
| --- | --- |
| `start()` | Switches your game to Door mode. Stop your own frame loop, skip menus and "click to play" screens, and open the doorway from step 1. If assets are still loading, return a promise that resolves when the view from your door has loaded and the physics has settled. The viewer waits up to 60 seconds. Return the [labels](#label-your-buttons) for your buttons. |
| `place(pose)` | Puts the player's **eye** at `pose.x`, `pose.y`, `pose.z` and stops them moving. When a player arrives, this is just inside a door, 1.6 m above its floor, or your `start`. If they walk into a door that isn't open, it is just in front of that door, at the height their eye already had. Move enemies away from there. |
| `move(input, dt)` | Runs one step of your game and returns the player's eye position as `{ x, y, z }`. `dt` is in seconds and can be as long as 0.1. It isn't called while the player has a viewer menu open. |
| `draw(pose, active)` | Draws your world from exactly this camera, filling the window. When `active` is false, a player in another game is looking in through your door. Then don't advance the game, and hide the HUD and the player's own character. |

If your engine runs game logic inside its render call, skip that logic while `active` is false. If your camera is also your player, as in many first-person games, detach its own controls and draw with a second camera.

If your engine owns its frame loop and can't be stopped, keep it paused. Unpause it only around one step in `move` and one render in `draw`. In React Three Fiber, set `frameloop="never"` and call `advance` in `draw`, and load everything that suspends before `start` resolves.

### Label your buttons

The viewer shows a button for **E** or **V** only if you name it, and players on a phone can't use either one without its button. Return any of these from `start`:

| Label | Longest | Shown |
| --- | --- | --- |
| `action` | 40 characters | Beside **E** |
| `inspect` | 40 characters | On the button for **V** |
| `hint` | 90 characters | Once, when a player arrives |

Keep them short. A label that is too long stops your game from loading.

### Move the player

| Field | Keys in the viewer | Meaning |
| --- | --- | --- |
| `input.forward` | **W** **S**, up and down arrows, touch stick | −1 to 1, positive is forward |
| `input.side` | **A** **D**, touch stick | −1 to 1, positive is right |
| `input.lift` | **Space** and **Shift**, held | 1 for Space, −1 for Shift. Use it to jump or fly. |
| `input.action` | **E** | True for one step per press. Use it for your main action. To aim, point your camera with `input.yaw` and `input.pitch` first, because `draw` hasn't run yet. |
| `input.inspect` | **V** | Turns on with one press and off with the next. Use it for a second mode, such as a map or a different set of controls. |
| `input.yaw`, `input.pitch` | Drag, left and right arrows | Where the player looks. The camera already uses them. Copy them into your player if your game aims or steers with its own angles. |

To move relative to where the player looks, at your game's own speed in meters per second:

```js
const sin = Math.sin(input.yaw)
const cos = Math.cos(input.yaw)
player.x += (input.side * cos - input.forward * sin) * speed * dt
player.z += (-input.side * sin - input.forward * cos) * speed * dt
```

If your game needs mouse look, a cursor or more than one button, see [Ask for more controls](#ask-for-more-controls).

You don't detect doors. When the eye position you return passes through one, the viewer hands over to the next game. If that game isn't ready, the viewer calls `place` just in front of the door and holds them there like a wall until it opens or they step away. A jump of more than 2.5 m in one frame counts as a teleport, so respawning is safe. A fast vehicle can cover that much between frames and miss the door, so slow it down nearby. The player's eye must be under the arch, at most 4.7 m above the door's floor.

### Ask for more controls

Skip this if moving, looking and **E** are enough. Otherwise list what your player can do in the object you return from `start`, next to your labels:

```js
async start() {
  // As before, then
  return {
    action: 'Fire', // For older viewers, which only have E
    controls: {
      pointer: 'lock',
      actions: [
        { id: 'fire', label: 'Fire', bind: 'primary' },
        { id: 'reload', label: 'Reload', bind: 'KeyR' },
      ],
    },
  }
}
```

| `pointer` | How the player looks |
| --- | --- |
| `drag` | By dragging, as usual |
| `lock` | By moving the mouse, after one click that isn't reported to you. **Esc** lets go of the mouse and its buttons, without pausing. Aim at the middle of the screen, and draw your own crosshair. |
| `cursor` | By dragging with the right button, so the mouse can point at things |

List up to eight `actions`. Each has an `id`, a `label` of at most 18 characters and its own `bind`, which is one of:

- `primary` or `secondary`, the mouse buttons
- `KeyC`, `KeyE`, `KeyF`, `KeyG`, `KeyQ`, `KeyR`, `KeyX`, `KeyZ`, or `Digit1` to `Digit9`
- `Space`, `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, which then stop moving the player

**W A S D** always move. For sprint or crouch, Shift is `input.lift` below 0. The viewer shows each action as a button, so they work on a phone too.

In `move`, `input` then also has:

| Field | Meaning |
| --- | --- |
| `input.held` | The `id`s that are down now, such as `['fire']` |
| `input.presses` | How often each was pressed since the last `place`, such as `{ fire: 12, reload: 1 }`. Presses while a menu is open don't count. |
| `input.pointer` | With `cursor`, `{ x, y }` from 0 to 1 from the top left, or `null` while the mouse is elsewhere |
| `input.controls` | What this viewer allowed, such as `{ pointer: 'lock', actions: ['fire', 'reload'] }`. It leaves out anything it can't do. An older viewer sends none of these four fields. |

```js
let seen = {} // In your place function, set seen = {}

// How many times an action was pressed since the last step. Call it once for each action.
function pressed(input, id) {
  const count = input.presses?.[id] ?? 0
  const fresh = count - (seen[id] ?? 0)
  seen[id] = count
  return fresh
}

// In move
const old = !input.controls?.actions.includes('fire') // Then use E
const fire = old ? input.action : pressed(input, 'fire') > 0 // One shot per click
const spray = fire || input.held?.includes('fire') // Keeps firing. A quick click may never show up in held.
if (pressed(input, 'reload') || (old && ammo === 0)) reload()
```

Once the viewer allows any of your actions, it hides the `action` label and `input.action` stays false. Bind `KeyE` if you still want **E**. **V** works as before. The viewer sets `fov`, so a scope can't zoom the camera.

### Draw the camera

At `yaw` 0 and `pitch` 0 the camera looks towards −Z. Positive `yaw` turns left and positive `pitch` looks up, both in **radians**. Yaw is applied before pitch. `fov` is the **vertical** field of view in **degrees**.

`pose.near` is set while someone looks in through your door. Use it as the camera's near clipping distance. The camera is then outside your door, up to 28 m behind it, and this hides the wall and anything else in between.

| Engine | Set the camera |
| --- | --- |
| Three.js | `renderer.setSize(innerWidth, innerHeight)`<br>`camera.position.set(pose.x, pose.y, pose.z)`<br>`camera.rotation.set(pose.pitch, pose.yaw, 0, 'YXZ')`<br>`camera.fov = pose.fov`<br>`camera.near = pose.near ?? 0.1`<br>`camera.aspect = innerWidth / innerHeight`<br>`camera.updateProjectionMatrix()`<br>`renderer.render(scene, camera)` |
| Babylon.js | `camera.position.set(pose.x, pose.y, -pose.z)`<br>`camera.rotation.set(-pose.pitch, -pose.yaw, 0)`<br>`camera.fov = pose.fov * Math.PI / 180`<br>`camera.minZ = pose.near ?? 0.1`<br>`scene.render()`<br>Babylon's Z points the other way. Every `z` in `door.json` and `move` is minus the Babylon `z`, and a door whose walkable side is Babylon +Z has `yaw` 3.1416. |
| 2D canvas | See [2D games](#2d-games) |
| Your own renderer | See [Your own 3D renderer](#your-own-3d-renderer) |

### Let your objects pass in front

Skip this if nothing of yours ever stands between the player and the door. Normally the viewer lays the other game over yours, so it covers a tree or a held weapon in front of the opening. To avoid that, make your opening transparent. The viewer then puts the other game behind your canvas.

1. Return `composite: 'cutout'` from `start`, next to your labels.
2. Create your renderer with a transparent canvas, and don't give the page a background. Keep your sky opaque.
3. Fill the opening with a shape that erases what is behind it. Show it only when `draw` gets `active` as true.

In Three.js, create the renderer with `alpha: true` and add this shape:

```js
const arch = new THREE.Shape([new THREE.Vector2(-1.8, 0), new THREE.Vector2(1.8, 0)])
arch.absarc(0, 3.1, 1.8, 0, Math.PI)
const hole = new THREE.Mesh(
  new THREE.ShapeGeometry(arch, 24),
  new THREE.MeshBasicMaterial({ color: 0, opacity: 0, blending: THREE.NoBlending, side: THREE.DoubleSide, fog: false }),
)
hole.renderOrder = -1
hole.position.set(0, 0, 0) // x, y and z of your door in door.json
hole.rotation.y = 0 // its yaw
scene.add(hole)
```

Then set `hole.visible = active` in `draw`. The opening is dark until the other game has loaded. For other engines, see [the protocol](https://github.com/mwufi/openworld/blob/main/PROTOCOL.md#stop-scenery-showing-through-doors).

## 4. Know what differs in Door mode

- **You get no keyboard, mouse, touch or pointer lock events.** Everything arrives in `input`. Remove anything that waits for a click. If your game listens for `keydown`, you can send it a `KeyboardEvent` of your own.
- **Players arrive with their eyes at 1.6 m.** If your player is taller or shorter, change the height gradually as they walk. They can leave at any height that fits under the arch.
- **`alert`, `confirm`, `prompt`, popups and downloads are blocked.** Sound may be blocked too, so never wait for audio to start.
- **`localStorage` is separate** from the one on your own page and starts empty. Check that your game starts without a save.
- **Keep drawing.** The viewer closes a game that sends no frame for 20 seconds. The code above sends one per animation frame.

## 5. Check it

Serve your game on `localhost` with the header `Access-Control-Allow-Origin: *` on `door.json`. Python's `http.server` and most development servers don't add it by default. This small server does, with Node and no packages. Save it outside your game's folder as `serve.mjs`, then run `node serve.mjs path/to/game 8086`.

```js
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'

const root = resolve(process.argv[2] ?? '.')
const port = Number(process.argv[3] ?? 8086)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' }
createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  if (path.endsWith('/')) path += 'index.html'
  const file = resolve(root, '.' + path)
  const data = file.startsWith(root + sep) && (await readFile(file).catch(() => null))
  if (!data) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Access-Control-Allow-Origin': '*' })
  res.end(data)
}).listen(port, '127.0.0.1', () => console.log('http://localhost:' + port + '/'))
```

Then walk into it. This opens your game next to another one in a real browser, walks in through your door, turns around and walks out. It needs Node 22 or later and Chrome. Clone it outside your game's folder.

```sh
git clone https://github.com/mwufi/openworld.git
cd openworld
npm ci
npm run check:world -- http://localhost:8086/#front --play --shots ../door-shots
```

`#front` is your door's `id`. If Chrome isn't found, set `CHROMIUM_PATH` to its executable. On a machine without a graphics card, add `--software`.

It must print `handshake → preview → camera → crossing → arrival → return`. It also prints `arrival only` beside a door with no `href`, and a link that works only if you run a viewer on this computer. Both are normal. If it stops early, the step says what to fix:

| Stops at | Usual cause |
| --- | --- |
| `launch` | The game asked another site for a file, such as a decoder on a CDN. The error names it. Host the file with your game. |
| `preflight` | `door.json` is missing, invalid, or served without the header above |
| `handshake` | `start` threw an error, or waited for a click, audio or a save |
| `preview` | `draw` threw an error, or `connectDoor` was changed |
| `camera` | The pose was changed before it was sent back |
| `crossing` | Your game stopped sending frames, often because `draw` is very slow |
| `arrival` | `place` put the player somewhere else, or they fell or were pushed by collision |
| `return` | Something blocks the way out, such as a collider in the doorway, or movement goes the wrong way. The error says how close the player got. |

**Then look at the two pictures.** The check can't judge them. `1-through-the-door.png` must show your world through the other game's archway, and not a wall. `2-inside.png` must show the view from just inside your door, the right way up and at a sensible scale. The same things should appear in both, on the same sides. The first may show the inner edge of your own door frame.

The check only walks straight in and out. Look over the rest yourself: jumping, the action key, and walking sideways into the wall beside the door.

Last, open your game on its own page and confirm that nothing changed.

## 6. Put it online

Host the folder on any static host over HTTPS. Two things must be true:

- `door.json` is served with `Access-Control-Allow-Origin: *`.
- Your page may be embedded. Don't send `X-Frame-Options`, and if you send a `frame-ancestors` policy, allow the viewer.

| Host | What to do |
| --- | --- |
| GitHub Pages | Add an empty `.nojekyll` file at the root of the site, or `.well-known` is skipped. The header is already sent. |
| Netlify, Cloudflare Pages | Add a `_headers` file with `/.well-known/door.json` on one line and `  Access-Control-Allow-Origin: *` on the next |
| Vercel | Add the header for that path under `headers` in `vercel.json` |

Then open `https://door-viewer.go-tools.workers.dev/` , press **L** and paste your game's URL. Share the link it gives you, or put your URL in another game's `href`.

## Convert units and axes

Convert only in `place`, `move`, `draw` and `door.json`, and leave the rest of your game alone. Door's origin can be anywhere. Putting it at your door is easiest.

| Your game | Conversion from Door's `x`, `y`, `z` |
| --- | --- |
| Centimeters, Z up, right-handed | `gameX = x * 100`, `gameY = -z * 100`, `gameZ = y * 100` |
| Left-handed, Y up | `gameX = x`, `gameY = y`, `gameZ = -z`, `gameYaw = -yaw` |
| A flat map in pixels, Y down, `scale` pixels per meter | `mapX = originX + x * scale`, `mapY = originY + z * scale` |

On that map, the player looks along `(-sin(yaw), -cos(yaw))`. For a heading where 0 points right and angles grow clockwise, that is `Math.atan2(-Math.cos(yaw), -Math.sin(yaw))`.

## 2D games

A doorway is seen in 3D, so a 2D game becomes a surface in a 3D space that the player walks in. You don't need a 3D engine. The browser can place your existing canvas with CSS.

```js
const PX = 100 // CSS pixels per meter
let doorView, doorWorld

// Call this in start.
function openDoorView(sky) {
  doorView = document.createElement('div')
  doorView.style.cssText = `position:fixed;inset:0;overflow:hidden;z-index:1000;background:${sky}`
  doorWorld = document.createElement('div')
  doorWorld.style.cssText = 'position:absolute;left:50%;top:50%;transform-style:preserve-3d'
  doorView.append(doorWorld)
  document.body.append(doorView)
}

// Put an element in the world, centered on x, y, z in meters. It stands
// upright facing +Z, turned by yaw. With flat, it lies on the ground.
function put(element, { x = 0, y = 0, z = 0, yaw = 0, flat = false, pixelsPerMeter = PX }) {
  doorWorld.append(element)
  element.style.cssText += ';position:absolute;left:0;top:0;margin:0;max-width:none'
  element.style.width ||= 'max-content'
  element.style.transform =
    `translate(-50%, -50%) translate3d(${x * PX}px, ${-y * PX}px, ${z * PX}px) ` +
    `rotateY(${yaw}rad) ${flat ? 'rotateX(90deg)' : ''} scale(${PX / pixelsPerMeter})`
}

// Call this in draw.
function drawCamera(pose) {
  const distance = innerHeight / 2 / Math.tan((pose.fov * Math.PI) / 360)
  doorView.style.perspective = distance + 'px'
  doorWorld.style.transform =
    `translateZ(${distance}px) rotateX(${pose.pitch}rad) rotateY(${-pose.yaw}rad) ` +
    `translate3d(${-pose.x * PX}px, ${pose.y * PX}px, ${-pose.z * PX}px)`
}
```

You can `put` any element, even an iframe with your whole page in it. Moving an iframe reloads it, so wait for its `load` event after `put`. For each side of the door frame, use a `div` with its own `width`, `height` and `background` style, where 100 CSS pixels are a meter. A picture works the same way, and so does the container of a game made of HTML. `doorView` covers your page, so add your HUD to it with `doorView.append(hud)`. CSS has no near clipping distance, so put the door at the edge of the world with nothing beyond it.

**Top-down game.** Lay the canvas on the ground and let the visitor be your hero, walking on it. For a 640 × 480 canvas at 32 pixels per meter:

- `put(canvas, { flat: true, pixelsPerMeter: 32 })` makes a floor of 20 × 15 m around the origin. The canvas's right is +X and its bottom is +Z.
- A door in the middle of the top edge is at `z: -7.5` with `yaw` 0.
- A hero at pixel `(px, py)` stands at `x = (px - 320) / 32`, `z = (py - 240) / 32`, with the eye at `y: 1.6`.
- Don't draw the hero, since the camera is their eyes. Flat sprites look thin from there, so `put` upright pictures for the ones that matter.

**Side-on game.** Stand the canvas up like a cinema screen, with a floor in front of it. For an 800 × 400 canvas at 80 pixels per meter, which is 10 × 5 m:

- `put(canvas, { y: 2.5, z: 0, pixelsPerMeter: 80 })` stands it on the ground, facing +Z.
- A door opposite it at `z: 8` with `yaw` 3.1416 lets visitors walk in facing the screen.
- Share the controls. `input.forward` walks the visitor, `input.side` moves your character and `input.lift` above 0 jumps.

**Puzzle, card or menu game.** Hang your whole page on a wall in an iframe and send it key presses. [2048 with a door](https://github.com/mwufi/openworld/tree/main/examples/2048) does this without changing any of 2048's files. **V** switches between walking and playing.

## Your own 3D renderer

These are the camera's axes in Door's coordinates. `dx`, `dy`, `dz` is a point minus the eye.

```js
const sy = Math.sin(pose.yaw), cy = Math.cos(pose.yaw)
const sp = Math.sin(pose.pitch), cp = Math.cos(pose.pitch)
const right = [cy, 0, -sy]
const up = [sy * sp, cp, cy * sp]
const ahead = [-sy * cp, sp, -cy * cp]
const width = canvas.width, height = canvas.height // Any resolution, stretched to fill the window
const focal = height / 2 / Math.tan((pose.fov * Math.PI) / 360) // pixels

// Project a point
const depth = dx * ahead[0] + dy * ahead[1] + dz * ahead[2]
const screenX = width / 2 + (focal * (dx * right[0] + dz * right[2])) / depth
const screenY = height / 2 - (focal * (dx * up[0] + dy * up[1] + dz * up[2])) / depth
```

Clip triangles to `depth > (pose.near ?? 0.05)` before you divide, and paint from far to near.

To cast a ray instead, its direction through a pixel is `ahead * focal + right * (screenX - width / 2) - up * (screenY - height / 2)`. Start it where its depth reaches `pose.near`.

**Grid raycasters** can't look up or down, so they need a second renderer for Door mode. Cast one ray per pixel into a canvas about 320 pixels wide. Intersect each ray with the floor plane and with a box for each wall cell, and keep the nearest hit. Treat everything outside the map as empty, because a neighbor's camera stands out there.

## The messages

The pasted code handles these for you. You need them only to debug or to write your own version.

| Message | Direction | Contents |
| --- | --- | --- |
| `connect` | To your window | `protocol`, with a `MessagePort` in `event.ports[0]`. Everything else uses that port. |
| `ready` | From you | `protocol`. Send it once, when you can draw. |
| `preview` | To you | `visit`, `pose`. Someone is looking in. Draw this view. |
| `activate` | To you | `visit`, `pose`. The player is in your game, here. |
| `input` | To you | `visit`, the fields under [Move the player](#move-the-player), `fov` and `paused` |
| `suspend` | To you | `visit`. Nobody is looking. Stop drawing. |
| `frame` | From you | The latest `visit`, and the `pose` you drew |

## Go further

None of this is needed.

- [Protocol](https://github.com/mwufi/openworld/blob/main/PROTOCOL.md): every message and field.
- [Accounts](https://github.com/mwufi/openworld/tree/main/examples/accounts): recognize a returning player, with or without your own login.
- [Saves, scores and names](https://github.com/mwufi/openworld/blob/main/PROTOCOL.md#optional-player-services) that follow the player.
- [SDK](https://github.com/mwufi/openworld/tree/main/sdk): the same thing as a typed module, if you'd rather import it.
