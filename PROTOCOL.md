# Doorway v2

A door links one game URL to another. The browser loads both games locally and lines up their cameras. The player can walk into a world whose developer has never heard of the world they came from.

Use the smallest integration that fits.

| You want to… | What you need |
| --- | --- |
| Link to a game that already supports Door | Add its URL to your game’s doors. No changes on the other end. |
| Link to ordinary HTML | Use `mode: "link"`. The player confirms before opening a new tab. |
| Let someone walk into your game | Implement [a manifest and ten messages](#what-a-game-must-implement). The SDK handles the messages for you. |
| Sign in players on an existing website | Use [Sign in with Door](examples/player-service/README.md#sign-in-from-an-existing-website). You can skip the manifest, frames and rendering protocol. |

**Status.** The [reference viewer](browser/), the [SDK](sdk/) and the [example games](examples/) implement version 2, identified on the wire as `doorway/2`. No outside team has implemented it yet, so expect some rough edges and [tell us](https://github.com/mwufi/openworld/issues/new) where the spec is unclear.

**The protocol.** [What a game must implement](#what-a-game-must-implement) · [How the other game appears](#how-the-other-game-appears-in-your-doorway) · [Host a world](#host-a-world) · [Connect an engine](#connect-an-engine) · [Align the cameras](#align-the-cameras) · [Stop scenery showing through doors](#stop-scenery-showing-through-doors) · [Implement the messages yourself](#implement-the-messages-yourself) · [Tell a visitor what the game needs](#tell-a-visitor-what-the-game-needs)

**Beyond the protocol.** [Optional player services](#optional-player-services) · [Try a fourth game](#try-a-fourth-game) · [Test a local game](#test-a-local-game) · [Record a preview](#record-a-preview)

## What a game must implement

A game is Door-compatible when it does these three things.

1. **Publish a manifest.** Serve [`.well-known/door.json`](#host-a-world) with a name, a runtime page and at least one door.
2. **Handle ten messages.** Your runtime page sends three and handles seven, listed below.
3. **Draw from the camera it is given.** Use the [shared units and axes](#align-the-cameras) so both games line up at the doorway.

| | Your game sends | Your game handles |
| --- | --- | --- |
| **Let players walk in** | `ready`, `frame` | `connect`, `preview`, `activate`, `input`, `suspend` |
| **Let players walk out** | `cross` | `doors`, `stay` |

Everything else in this document is optional. A game that skips the second row still accepts visitors, but they can't walk back out.

There are two ways to do it.

- **Use the SDK.** [Its adapter](#connect-an-engine) handles all ten messages. You call `ready` once and `present` every frame.
- **Write it yourself.** [Implement the messages yourself](#implement-the-messages-yourself) gives the exact fields and a complete example in about 70 lines, with no dependencies.

Either way, `npm run check:world -- URL --play` [walks into your local game and back out](#test-a-local-game) to confirm it works.

## How the other game appears in your doorway

Your game never draws the other game. You don't need its engine, its assets or any of its code.

The Door viewer is a web page that loads both games in the player's browser, each in its own iframe. The other game runs its own web build and draws itself. On every frame the viewer works out what the player would see through the door, sends that camera to the other game in a `preview` message, and shows the result in your doorway.

| Mode | What the viewer does | What your game does |
| --- | --- | --- |
| Default | Lays the other game over yours, clipped to the arch | Draw a door frame around the opening |
| [Cutout](#stop-scenery-showing-through-doors) | Puts the other game behind yours | Make the opening transparent, so your own objects can pass in front of it |

The same applies in reverse. When another game has a door to yours, you receive `preview`, draw from that camera and answer with `frame`.

- **You can't read the picture.** The protocol doesn't share pixels, so you can't use the live view as a texture, reflect it or apply effects to it.
- **It needs a viewer.** When your game runs on its own page there is no live view. Show a closed door or an ordinary link there.
- **Both games must run in a browser.** Unity, Unreal and Godot games need a web build. A native game can only link out.

## Host a world

At `https://play.example/game/`, serve `/game/.well-known/door.json` with anonymous CORS, for example `Access-Control-Allow-Origin: *`. The browser fetches it without credentials, redirects or a referrer. Keep it under 64 KiB.

```json
{
  "protocol": "doorway/2",
  "name": "Pier",
  "runtime": "./play/",
  "start": { "z": 4 },
  "entrance": "pier",
  "doors": [
    { "id": "pier" },
    { "id": "race", "z": 8, "yaw": 3.141592654, "href": "https://race.example/#start" },
    { "id": "club", "mode": "link", "x": 6, "z": 4, "yaw": -1.570796327, "href": "./club/" }
  ]
}
```

- A bare game URL starts at `start`. An incoming connection targets the named fragment, or `entrance`, which defaults to the first door. A door with no `href` accepts arrivals. The browser temporarily routes the incoming door back to the previous game. Forward travel pushes that route onto a private stack and returning pops it. The manifest stays unchanged.
- A directory URL needs a trailing slash. Door also accepts the discovery URL or a direct JSON URL. Relative paths resolve against the game URL. The runtime must share its origin. Up to 32 doors may have distinct IDs that match `[a-zA-Z][a-zA-Z0-9_-]{0,47}`. An optional `name` labels a door. A world can include a six-digit hex `color` and an optional `permissions` list.
- Serve games and the browser on separate HTTPS origins. Loopback HTTP works locally. Allow the intended browsers in the runtime’s `frame-ancestors` policy. Serve WASM as `application/wasm`. The manifest needs CORS, the framed runtime needs permission to be embedded. The [reference configuration](tools/site.conf) keeps the top-level viewer and sign-in page out of frames.
- A game may ship a guest viewer on its own site. Keep account login on a trusted, separate browser origin. Treat games on the same origin as a single security principal, even under different paths.

## Connect an engine

The example runs in `play/main.js`. Put [door.js](sdk/door.js) and [geometry.js](sdk/geometry.js) in an `sdk/` folder next to `play/` and keep the [MIT notice](sdk/LICENSE). The starter already includes these files. If you use the [JavaScript and TypeScript package](sdk/), change the import below to `'@mwufi/door'`.

Create the adapter before the iframe load event. Call `ready` once your renderer can draw. Use your own movement and rendering functions in this loop.

```js
import { createDoor } from '../sdk/door.js'

const door = createDoor()
door.ready({ engine: 'My engine', action: 'Jump' })
let last = performance.now()

function tick(now) {
  requestAnimationFrame(tick)
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (!door.visible) return

  const p = { ...door.pose }
  if (door.active && !door.paused) {
    movePlayer(p, door.axes, dt)
    if (door.action) jump()
    door.action = false
  }
  drawWorld(p)
  door.present(p)
}
requestAnimationFrame(tick)
```

Use the supplied pose exactly in previews. In active play, the browser owns looking and FOV. Your simulation owns position, speed, collisions and abilities. `forward`, `side` and `lift` range from −1 to 1, positive forward, right and up. `action` latches **E** until consumed. `inspect` tracks **V**. A game can advertise `movement`, `flight`, `inspect` and an arrival `hint`. Use `door.on('enter', fn)` to place an existing character and `door.on('leave', fn)` to clear private displays. Other events include `reset`, `player`, `suspend` and `stay`.

An active game can change the **E** label by passing a third argument to `present`, for example `door.present(pose, '', 'Ride lift')`. Omit it to restore the label from `ready`. Keep it to 18 characters. Older browsers keep the initial label, so explain important actions in the game too.

Use `door.addDoor({ id: 'west', x: -6, yaw: Math.PI / 2, href: 'https://other.example/' })` to add or replace an exit at runtime. Remove it with `door.removeDoor('west')`. The game draws the frame and decides when its player can reach the exit.

## Align the cameras

A pose is `{ x, y, z, yaw, pitch, fov }`. Positions are in meters. Y points up. At zero rotation the camera looks along negative Z. Apply yaw around Y then pitch around local X in radians. Match the viewport aspect ratio and the vertical FOV in degrees.

Each door’s position is its floor center. Its local positive Z faces into the walkable area. At yaw zero a player on positive Z walks toward negative Z to leave. The arch is 3.6 m wide with 3.1 m straight sides and a semicircle of radius 1.8 m. Door converts the camera into entry coordinates, turns it half a turn, then places it in the other world. The result preserves pitch, FOV, height and side-to-side movement.

- `door.open(id)` tells you when a crossing is possible. Block travel through a missing or loading destination. At eye height 1.6 m (±0.1 m), within 1.6 m of center, step through to local Z between 0 and −0.65 m. Substep faster motion so the camera can’t skip the threshold. The SDK sends the crossing automatically from `present`. A trigger can also call `door.cross(id)` at the threshold.
- The reference browser checks recent input, pose continuity and entrance bounds. A rejected crossing sends `stay`. An accepted crossing transfers control and releases the old game’s input and player data. Games decide which local abilities to grant. Flight, vehicle speed and private state don’t transfer automatically.
- The browser keeps Back and Forward entries in the current tab and changes the URL fragment without a page reload. The share button copies the public game and entrance URL. A copied link omits the route, live position and player.

## Stop scenery showing through doors

The default mode clips the preview to an arch above the game. It works for a clear sightline. If your player can hold an object up, approach from behind a tree, or open a HUD over the doorway, opt into `door.ready({ composite: 'cutout' })`.

1. Keep the runtime page transparent and draw an opaque world. When `door.hasView(id)` is true, make the opening transparent in your own renderer. The browser puts the destination behind your frame. An open link, a loading scene or an exit behind you can have no view. Never make a hole just because `open` is true.
2. In 3D, test the opening against local depth. Draw nearer geometry normally. In 2D, cut the opening out of the background before drawing foreground sprites. Keep held objects and controls above it. See [Three.js](examples/coast/src/opening.js), [Godot](examples/garden/godot/opening.gdshader) and [Canvas 2D](examples/rally/site/road.js).
3. In the destination preview the camera starts outside the entrance. Clip away geometry between that virtual eye and the threshold. Otherwise a building behind the entrance can fill the view. Keep drawing the scene beyond it.
4. `door.bounds` optionally gives normalized preview bounds `[left, top, right, bottom]` for culling. Keep the same camera projection. `door.occluded` indicates that a painted opening fills the screen. In cutout mode you may hide the underlying scene if no foreground geometry is needed. Keep the HUD and simulation alive. Continue sending frames even when reusing a cached drawing.

The reference browser considers nearby doors within 28 m, shows at most two distinct previews, and keeps up to four games resident when idle worlds are available to evict. It doesn’t exchange video, colors, depth buffers or engine objects.

## Implement the messages yourself

You don't need this section if you use the SDK. The browser here means the Door viewer, which loads your runtime page in an iframe.

### The order of events

1. Your page loads. The browser sends `connect` with a private message port. You answer with `ready`.
2. A player nears a door that leads to you. The browser sends `preview` with a camera pose, repeatedly. You draw that view and answer with `frame`. Your first `frame` opens the door.
3. The player walks in. The browser sends `activate`, then a stream of `input`. You move the player, draw, and send `frame`.
4. The player walks out through one of your doors. You send `cross`. The browser answers with `suspend` if the crossing succeeded, or `stay` if it didn't.

A player who opens your URL directly goes from step 1 to step 3 with no preview. After a `suspend`, expect another `preview` or `activate` at any time.

### Messages you handle

`connect` arrives as a `message` event on `window`. Check that it came from the parent window and that its origin matches `document.referrer`. Keep `event.ports[0]`. Every later message, in both directions, uses that port.

| Message | Fields | What to do |
| --- | --- | --- |
| `connect` | `protocol` | Check that `protocol` is `doorway/2`. Keep the port and send `ready` when you can draw. |
| `preview` | `visit`, `pose`, `bounds`, `paused` | Draw the world from exactly `pose` and send `frame` with `active: false`. Don't move anything or show private UI. You can ignore `bounds` and `paused`. |
| `activate` | `visit`, `pose`, `doors` | The player is now in your game. Place them at `pose` and start simulating. Treat every door as closed until a `doors` message says otherwise. |
| `input` | `visit`, `forward`, `side`, `lift`, `yaw`, `pitch`, `fov`, `action`, `inspect`, `paused`, `occluded` | Copy `yaw`, `pitch` and `fov` to your camera. Move the player by the three axes, each from −1 to 1. Don't move while `paused`. |
| `doors` | `visit`, `doors`, `open`, `views` | Replace your list of doors. `open` holds the IDs a player can walk through now. Block the others like a wall. `views` only matters for [cutouts](#stop-scenery-showing-through-doors). |
| `stay` | `visit`, `pose` | Your `cross` was refused. Put the player at `pose` and continue. |
| `suspend` | `visit` | The player left or looked away. Stop drawing, clear held input and forget player information. |

- **Controls only arrive through `input`.** The browser keeps your iframe inert, so your page gets no keyboard, mouse or touch events.
- **`action` is true in a single `input` message** per press of **E**. If you read input once per frame, remember it until you use it. You can ignore `action`, `inspect` and `occluded` if your game has no use for them.
- **`doors` entries** have the form `{ id, x, y, z, yaw }`. They don't reveal where a door leads.
- **Ignore message types and fields you don't recognize.**

### Messages you send

```js
{ type: 'ready', protocol: 'doorway/2', engine: 'My engine' }
{ type: 'frame', visit, active: true, pose: { x, y, z, yaw, pitch, fov } }
{ type: 'cross', visit, door: 'pier', pose: { x, y, z, yaw, pitch, fov } }
```

| Message | When to send it |
| --- | --- |
| `ready` | Once, as your first message on the port and within 60 seconds. `engine` is required, up to 40 characters. |
| `frame` | After every drawing, in both preview and active play. Set `active` to false in a preview and true after `activate`. `pose` is the camera you drew. |
| `cross` | Once, when the player steps through an open door. [Align the cameras](#align-the-cameras) gives the exact threshold. Then stop sending frames until `stay` or a new visit. |

- **Echo `visit`.** The browser puts an integer `visit` in every message on the port. Copy the latest one into each `frame` and `cross`. The browser drops messages from an older visit.
- **Keep frames coming.** The reference browser closes a visible game after 20 seconds without a valid `frame`, even while paused.
- **Send valid poses.** Use finite numbers, pitch within ±π/2, FOV from 20 to 135 and a position less than 10,000 m from the origin. An invalid `frame` is ignored.

### A complete example

This is a whole Door-compatible game loop. Supply your own `movePlayer`, which must also stop the player at closed doors, and `drawWorld`. Our tests run this exact code.

```js
const protocol = 'doorway/2'
let port
let visit = 0
let mode = 'idle' // 'idle', 'preview' or 'active'
let pose
let input = null
let doors = []
let open = new Set()
let crossing = false

window.addEventListener('message', (event) => {
  if (port || event.source !== window.parent) return
  if (event.data?.type !== 'connect' || event.data.protocol !== protocol) return
  if (!document.referrer || new URL(document.referrer).origin !== event.origin) return
  port = event.ports[0]
  port.onmessage = ({ data }) => receive(data)
  port.postMessage({ type: 'ready', protocol, engine: 'My engine' })
})

function receive(m) {
  if (m.visit < visit) return
  visit = m.visit
  if (m.type === 'preview') {
    mode = 'preview'
    pose = m.pose
  } else if (m.type === 'activate') {
    mode = 'active'
    pose = m.pose
    doors = m.doors
    open = new Set()
    input = null
    crossing = false
  } else if (m.type === 'input' && mode === 'active' && !crossing) {
    input = m
    Object.assign(pose, { yaw: m.yaw, pitch: m.pitch, fov: m.fov })
  } else if (m.type === 'doors') {
    doors = m.doors
    open = new Set(m.open)
  } else if (m.type === 'stay') {
    pose = m.pose
    input = null
    crossing = false
  } else if (m.type === 'suspend') {
    mode = 'idle'
    input = null
    crossing = false
  }
}

function atThreshold(p, d) {
  const x = p.x - d.x
  const z = p.z - d.z
  const side = x * Math.cos(d.yaw) - z * Math.sin(d.yaw)
  const depth = x * Math.sin(d.yaw) + z * Math.cos(d.yaw)
  return depth <= 0 && depth >= -0.65 && Math.abs(side) <= 1.6 && Math.abs(p.y - d.y - 1.6) <= 0.1
}

let last = performance.now()
function tick(now) {
  requestAnimationFrame(tick)
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (mode === 'idle' || crossing) return
  const active = mode === 'active'
  if (active && input && !input.paused) movePlayer(pose, input, dt)
  drawWorld(pose)
  const exit = active && doors.find((d) => open.has(d.id) && atThreshold(pose, d))
  if (exit) {
    crossing = true
    port.postMessage({ type: 'cross', visit, door: exit.id, pose })
  } else {
    port.postMessage({ type: 'frame', visit, active, pose })
  }
}
requestAnimationFrame(tick)
```

### Optional messages

Add these only if you want the feature. The SDK supports all of them.

| Direction | Message | Use |
| --- | --- | --- |
| Game → browser | `error` | Report that your game couldn't start. It has no other fields. |
| Game → browser | `register` | Add or replace a door while running. Supply `door` with the same fields as the manifest. |
| Game → browser | `remove` | Remove a door. Supply its `id`. |
| Browser → game | `player` | Replace `player` and `bag` after a permission, profile or inventory change. |
| Game → browser | `request` | Call a [player service](#optional-player-services). Supply `visit`, an integer `id`, `method` and `args` while active. |
| Browser → game | `response` | Match `id` and read either `value` or `error`. An error can include a `code`: `permission` (the player isn’t signed in or hasn’t approved this), `offline` (try again later) or `conflict` (a newer save exists). |

Some required messages carry optional fields too.

- `ready` accepts `action`, `movement`, `flight`, `inspect`, `hint` and `composite`, described in [Connect an engine](#connect-an-engine) and [Stop scenery showing through doors](#stop-scenery-showing-through-doors). `action` and `inspect` allow 40 characters, `movement` 14 and `hint` 90. An invalid label stops the game from loading.
- `frame` accepts `stats`, a short text for the frame-rate display, and `action`, which changes the **E** label.
- `activate` can include `reset`, `player` and `bag`. When `reset` is true, restart the player's local progress.

The reference code is in [Peer](browser/peer.js), [Navigation](browser/navigation.js) and the [geometry helpers](sdk/geometry.js).

## Tell a visitor what the game needs

These optional manifest fields let the viewer check a device before it loads a game. Only declare requirements that would actually prevent play.

```json
{
  "requires": ["webgl2", "gpu"],
  "preview": { "poster": "./preview/cover.webp", "video": "./preview/tour.mp4" }
}
```

- `webgl2` allows both software and accelerated WebGL 2. `wasm` checks for WebAssembly. `webgpu` needs an available adapter.
- Add `gpu` when software rendering is impractical. The reference client asks WebGL 2 to reject a major performance caveat. With `webgpu` it requires an adapter explicitly reported as non-fallback. This is a browser hint. It can't guarantee frame rate or verify a physical graphics card. Keep device checks and recovery inside your engine too.
- All listed features are required. An empty or absent list works as before. This viewer treats unknown names as unavailable. Older clients may ignore the extension. The viewer sends no hardware details to a game.
- Host a poster, a video or both on the **game origin** with anonymous CORS, the correct content type, and no redirects. The viewer accepts PNG, JPEG, WebP and AVIF up to 2 MiB and MP4 or WebM up to 8 MiB. Use short silent clips. The client asks before fetching a video. `npm run check:world -- URL` also reads the media to check its actual byte size. Test playback on your target devices.

When a requirement is missing, the game frame stays unloaded. Clicking the destination or walking up to that door offers the preview and a way back. Live views in supported games still use the destination's own renderer.

## Optional player services

Declare only the permissions you need. `door.connect()` opens a consent request in response to a player choice. A decline can return `null`. A successful grant is scoped to this game origin. The browser never sends an account session or wallet to a game. Use `door.ticket()` when your own server requires verified identity. The [accounts example](examples/accounts/) has the server middleware for new and returning players.

| SDK | Effect |
| --- | --- |
| `door.player` | With `profile`, read a display name and color. Otherwise null. |
| `door.load(slot)`, `door.save(data, slot, version)` | Local by default. The `saves` grant enables cloud storage. Reload on version conflict. |
| `door.collect({ id, name, icon })` | Add a keepsake under this game’s origin. The `souvenirs` grant also saves finds from this game online. |
| `door.bag`, `door.inventory()` | A game can see its own local finds. The `inventory` grant reveals items and issuing origins across games. |
| `door.submit(score, board)`, `door.scores(board)` | Local personal best, or the game’s leaderboard with `scores`. |

The [identity guide](examples/player-service/README.md) covers game-specific IDs, signed tickets, provider discovery, login, revocation, API calls and parties. A guest never needs the service. See [Doorway v1](docs/doorway-1.md) for the older two-site protocol.

## Try a fourth game

Start the [Compose demo](examples/README.md#run-everything). Run `npm run example` with Node 24. In [Door](http://localhost:8080/), press **L**, enter `http://localhost:8085/` and press **Enter**. Walk forward to see the ordinary link. Press **T** and walk into Neon Rally. Turn around again to return to the test track. Rally has no hardcoded link to this example.

See the [example manifest](examples/hello/.well-known/door.json), [game loop](examples/hello/play/index.html) and [simple projection](examples/hello/play/draw.js). To check a deployment, run `npm run check:world -- https://play.example/game/#pier`. The checker validates discovery, the entrance and common embedding headers. Open the URL it prints to test the live handshake.

To start from a project you can edit, follow [Make your own game](docs/#make-your-own-game). The [starter](examples/starter/play/main.js) runs on its own and connects to Door when embedded. Its two entrances match the local guide’s manifest builder.

## Test a local game

Run your trusted game on localhost. In a Door checkout with Node 24 and Chrome or Chromium installed, run these commands. Substitute your own game URL and entrance. The viewer and the second game run in memory, so you can test without Compose or an account.

```sh
npm ci
npm run check:world -- http://localhost:8086/#pier --play
```

The default check reads the manifest, runtime headers and preview files. Only `--play` runs your game code. It opens a fresh guest profile, starts the Pier example on a separate origin, checks two reported preview poses, walks into your entrance, turns around and walks back. It declines sharing requests and skips other destinations. This checks the messages and movement. Look at the game yourself for depth, clipping and frame rate.

| Option | Use |
| --- | --- |
| `--json` | Run `node tools/check-world.mjs URL --play --json` for a single JSON result. An error gives `step`, `error`, completed `checks` and a nonzero exit status. |
| `--software` | Try a software renderer in local or CI Chromium. Games declaring `gpu` still need a hardware worker. |
| `--assets http://localhost:8087` | Allow reads from another trusted loopback origin, for example the Workshop supplying Night Market. Repeat for other local asset servers. |

Use `CHROMIUM_PATH` to select an executable and `BROWSER_ORIGIN` to test the embedding policy for a local viewer origin. It defaults to `http://localhost:8080`. The playtest blocks redirects, WebSockets, writes and other network origins. Use an isolated worker and a build you trust. A game with a custom movement system or one-way entrance may need a manual test.

## Record a preview

You can record a real game from a trusted local build on your computer or on an isolated build server. Start the [Pier game](docs/#make-your-own-game) on port 8086. In a second terminal, from the Door checkout with Node 24, Chrome or Chromium and FFmpeg with libx264 installed, run

```sh
npm ci
npm run record:preview -- http://localhost:8086/ ../pier/clip --attach
npm run check:world -- http://localhost:8086/
```

The recorder creates a **new** folder with a JPEG, a four-second silent MP4 and a JSON fragment. Publish the folder beside the game's `.well-known` directory. `--attach` replaces just the manifest’s `preview` value after checking that the local file describes the running game. Omit it to review and merge `preview.json` yourself. Use a fresh folder name for each recording and configure anonymous CORS there.

The camera pans from `start`. Include an entrance like `#pier` to look into the game from there. Door uses the same preview messages as a live doorway. It waits for the game to report each camera pose, never activates a player and never loads the linked destination. Keep personal information out of the scene and inspect the clip before sharing.

- Set `CHROMIUM_PATH` if the executable isn't found. The test viewer uses `http://127.0.0.1:9997`, or port 9998 if 9997 is the game's origin. Allow it to frame your local runtime.
- Supply only trusted loopback builds. Serve dependencies locally without redirects. Use `--assets http://localhost:8087` to permit a second local source, for example when recording `http://localhost:8088/p/market/`. Browser request filtering is no substitute for isolating the worker. Keep it away from secrets and untrusted submissions.
- Use `--software` for software WebGL on a CPU worker. A game declaring `gpu` needs a machine and browser with acceleration. Workshop's [shared renderer](examples/workshop/HOSTING.md#storage-and-rendering) accepts validated district data only.
