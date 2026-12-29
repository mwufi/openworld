# Add Door to your game

This page is everything you, or your coding agent, need to let players walk into a web game from other games and back out. There is nothing to install. You add one JSON file and about 45 lines of JavaScript, and your game keeps working on its own page exactly as before.

**Handing this to a coding agent?** Paste this:

> Add Door to this game by following https://raw.githubusercontent.com/mwufi/openworld/main/docs/add-door.md. Don't add any dependencies. Keep the game working on its own page. Finish by running the check in step 5 and show me its output.

## How it works

A page called the viewer loads your game and another game in two iframes. Each game draws itself. The viewer tells each one where the camera is, so the views line up at a doorway, and passes the controls to whichever game the player is in. The viewer reads the keyboard and mouse, turns the camera and notices when the player walks through a door. Your game moves the player and draws.

Your game must run in a browser. It can use any engine or none.

## 1. Choose where your doors go

A door is an open archway in your world, 3.6 m wide and 4.9 m tall. You need at least one. Players arrive through it and leave through it.

Door measures in meters, with **Y up**. `x`, `y`, `z` is the center of the doorway **on the floor**. `yaw` says which way the door faces, meaning the side a player walks on:

| The walkable side is towards | `yaw` |
| --- | --- |
| +Z | `0` |
| +X | `1.5708` |
| −Z | `3.1416` |
| −X | `-1.5708` |

For example, a door in the wall at the far −Z end of a room faces +Z, so its `yaw` is 0.

Two rules for a spot that works:

- **The player's eye must be able to pass through it.** Collision that stops a player short of the wall also stops them short of the door. Remove or skip the collider inside the doorway.
- **Nothing solid may stand in or behind it.** Visitors look in through the door from outside, so your camera is placed up to 28 m *behind* the door, looking in. A wall across the opening, or a building behind it, would block the whole view. The edge of the map is a good place. Otherwise hide what's in the way while `active` is false.

Draw something around the opening so players can find it. You don't draw what's inside. The viewer does.

## 2. Publish door.json

Serve this file at `.well-known/door.json`, next to your game's `index.html`. For a game at `https://you.example/game/` that is `https://you.example/game/.well-known/door.json`.

```json
{
  "protocol": "doorway/2",
  "name": "My game",
  "start": { "x": 0, "y": 1.6, "z": 4, "yaw": 0 },
  "doors": [
    { "id": "front", "x": 0, "y": 0, "z": 0, "yaw": 0 },
    { "id": "race", "x": 0, "y": 0, "z": 8, "yaw": 3.1416, "href": "https://door-rally.go-tools.workers.dev/#start" }
  ]
}
```

- `start` is the camera position for a player who opens your game directly in a viewer. `y` is eye height, not the floor.
- A door **without** `href` is where visitors arrive. It leads back to the game they came from.
- A door **with** `href` leads to that game. It's optional. The one above goes to a public demo race.
- `id` starts with a letter and uses only letters, digits, `-` and `_`.
- If the game runs on a different page from `index.html`, add `"runtime": "./play/"` with its path.

## 3. Add the code

Paste this into your game unchanged, then write the four functions below it. It does nothing until a viewer connects.

```js
// Door, https://github.com/mwufi/openworld (doorway/2, MIT)
let port = null
let visit = 0
let pose = null // The camera to draw, or null while nobody is looking
let active = false // True while the player is in this game
let input = null

window.addEventListener('message', async (event) => {
  if (port || event.source !== window.parent) return
  if (event.data?.type !== 'connect' || event.data.protocol !== 'doorway/2') return
  port = event.ports[0]
  port.onmessage = ({ data }) => receive(data)
  await enterDoorMode()
  port.postMessage({ type: 'ready', protocol: 'doorway/2' })
  requestAnimationFrame(doorFrame)
})

function receive(m) {
  visit = m.visit ?? visit
  if (m.type === 'preview' || m.type === 'activate') {
    pose = m.pose
    active = m.type === 'activate'
    input = null
    if (active) placePlayer(pose)
  } else if (m.type === 'input') {
    input = { ...m, action: m.action || input?.action }
  } else if (m.type === 'suspend') {
    pose = null
    active = false
  }
}

let lastFrame = 0
function doorFrame(now) {
  requestAnimationFrame(doorFrame)
  const dt = Math.min(0.1, (now - lastFrame) / 1000)
  lastFrame = now
  if (!pose) return
  if (active && input) {
    const { yaw, pitch, fov } = input
    const eye = input.paused ? pose : movePlayer(input, dt)
    pose = { x: eye.x, y: eye.y, z: eye.z, yaw, pitch, fov }
    input.action = false
  }
  drawWorld(pose)
  port.postMessage({ type: 'frame', visit, pose })
}
```

| You write | It should |
| --- | --- |
| `enterDoorMode()` | Switch your game from its own page to Door. Stop your own frame loop, skip menus and "click to play" screens, and hide the cursor lock prompt. Return a promise if assets are still loading, and resolve it when you can draw. The viewer waits up to 60 seconds. |
| `placePlayer(pose)` | Put the player's **eye** at `pose.x`, `pose.y`, `pose.z`, and zero their velocity. The floor there is 1.6 m lower. |
| `movePlayer(input, dt)` | Run one step of your game, `dt` in seconds. Return the player's eye position as `{ x, y, z }`. |
| `drawWorld(pose)` | Draw your world from exactly this camera. When `active` is false a neighbor is looking in, so hide the HUD and anything private, and don't advance the game. |

**Moving.** `input.forward`, `input.side` and `input.lift` run from −1 to 1 and mean forward, right and up. To move relative to where the player looks:

```js
const speed = 5 // meters per second
const sin = Math.sin(input.yaw)
const cos = Math.cos(input.yaw)
player.x += (input.side * cos - input.forward * sin) * speed * dt
player.z += (-input.side * sin - input.forward * cos) * speed * dt
```

`input.action` is true for one step when the player presses **E**. Use it for your main action. `input.yaw`, `input.pitch` and `input.fov` are already in the pose. Don't turn the camera yourself.

**Drawing.** At `yaw` 0 and `pitch` 0 the camera looks along −Z. Positive `yaw` turns left and positive `pitch` looks up, both in radians. Yaw is applied before pitch. `fov` is the **vertical** field of view in **degrees**. The aspect ratio is your window's.

| Engine | Set the camera |
| --- | --- |
| Three.js | `camera.position.set(p.x, p.y, p.z)`, `camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ')`, `camera.fov = p.fov`, `camera.aspect = innerWidth / innerHeight`, `camera.updateProjectionMatrix()` |
| Babylon.js (left-handed) | `position.set(p.x, p.y, -p.z)`, `rotation.set(-p.pitch, -p.yaw, 0)`, `fov = p.fov * Math.PI / 180`. World Z is flipped, so flip it for doors and the player too. |
| Your own 3D | For a world point, take `dx, dy, dz` from the eye. Right is `dx*cos(yaw) - dz*sin(yaw)`. Ahead on the flat is `a = -dx*sin(yaw) - dz*cos(yaw)`. Depth is `a*cos(pitch) + dy*sin(pitch)` and up is `dy*cos(pitch) - a*sin(pitch)`. On screen, multiply right and up by `(innerHeight / 2) / tan(fov / 2) / depth` and measure from the center. |

**Different units or axes?** Convert at the edges, in `placePlayer`, `movePlayer`, `drawWorld` and `door.json`, and leave the rest of your game alone. For a game in centimeters with Z up, use `gameX = x * 100`, `gameY = -z * 100`, `gameZ = y * 100`.

**2D game?** The doorway needs a 3D camera, so put your game in a small room. Draw the floor with the projection above. A side-on game can go on a big screen on the wall. A top-down game can be the floor itself, with sprites standing up on it. Players walk around in it and use **E** to interact.

## 4. Know what differs inside a viewer

- **You get no keyboard, mouse, touch or pointer lock events.** Everything arrives in `input`. Remove anything that waits for a click.
- **Eye height is 1.6 m at a door.** Players arrive there at 1.6 m. If your player is taller or shorter, ease to your own height as they walk away. You can leave at any height up to 3 m.
- **You don't check doors.** Move the player and the viewer sees them walk through. If the next game isn't ready, the viewer calls `placePlayer` just in front of the door.
- **`alert`, `confirm`, `prompt`, popups and downloads are blocked.** Sound may be blocked too, so never wait for audio to start.
- **`localStorage` is separate** from the one on your own page. A missing save must not stop the game from starting.
- **Keep drawing.** Send a frame at least every 20 seconds while the player can see you. The code above sends one per animation frame.

## 5. Check it

Serve your game on `localhost` with this header on `door.json`:

```
Access-Control-Allow-Origin: *
```

This small server does that with Node and no packages. Save it outside your game's folder as `serve.mjs`, then run `node serve.mjs path/to/game 8086`.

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

Then walk into it. This opens your game next to another one in a real browser, walks in through your door, turns around and walks out. It needs Node 24 and Chrome.

```sh
git clone https://github.com/mwufi/openworld.git
cd openworld
npm ci
npm run check:world -- http://localhost:8086/#front --play
```

It must print `handshake → preview → camera → crossing → arrival → return`. If it stops early, the step says what to fix:

| Stops at | Usual cause |
| --- | --- |
| `preflight` | `door.json` is missing, invalid, or served without the header above |
| `handshake` | `ready` was never sent. `enterDoorMode` threw, or waited for a click or for audio. |
| `preview` | Nothing is drawn while `active` is false |
| `camera` | The frame's pose isn't the one you were given |
| `arrival` | `placePlayer` put the player somewhere else, or they fell or were pushed by collision |
| `return` | Something blocks the way out: a collider in the doorway, or movement in the wrong direction |

The check can't see your picture. Open the link it prints, or look at screenshots, and confirm that the view through the door shows your world and not the back of a wall.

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

## Go further

None of this is needed.

- [Protocol](https://github.com/mwufi/openworld/blob/main/PROTOCOL.md): every message and field, and how to let your own objects pass in front of a doorway.
- [Players and saves](https://github.com/mwufi/openworld/blob/main/PROTOCOL.md#optional-player-services): names, cloud saves and scores that follow the player.
- [SDK](https://github.com/mwufi/openworld/tree/main/sdk): the same thing as a typed module, if you'd rather import it.
