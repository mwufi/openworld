# Doorway v2

A door links one game URL to another. The browser loads both games locally and lines up their cameras. The player can walk into a world whose developer has never heard of the world they came from.

Use the smallest integration that fits.

| You want to… | What you need |
| --- | --- |
| Link to a game that already supports Door | Add its URL to your game’s doors. No changes on the other end. |
| Link to ordinary HTML | Use `mode: "link"`. The player confirms before opening a new tab. |
| Let someone walk into your game | Publish a manifest and connect your camera and input loop. |
| Sign in players on an existing website | Use [Sign in with Door](examples/player-service/README.md#sign-in-from-an-existing-website). You can skip the manifest, frames and rendering protocol. |

**Status.** The [reference viewer](browser/), the [SDK](sdk/) and the [example games](examples/) implement version 2, identified on the wire as `doorway/2`. No outside team has implemented it yet, so expect some rough edges and [tell us](https://github.com/mwufi/openworld/issues/new) where the spec is unclear.

**The protocol.** [Host a world](#host-a-world) · [Connect an engine](#connect-an-engine) · [Align the cameras](#align-the-cameras) · [Stop scenery showing through doors](#stop-scenery-showing-through-doors) · [Implement the messages yourself](#implement-the-messages-yourself) · [Tell a visitor what the game needs](#tell-a-visitor-what-the-game-needs)

**Beyond the protocol.** [Optional player services](#optional-player-services) · [Try a fourth game](#try-a-fourth-game) · [Test a local game](#test-a-local-game) · [Record a preview](#record-a-preview)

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

On iframe load the browser sends `{ type: 'connect', protocol: 'doorway/2' }` via `postMessage` to the declared runtime origin. Verify the parent window and origin. The SDK compares the origin with the origin-only referrer. Use `event.ports[0]` for all further messages. The browser uses a sandbox with scripts and the game’s own origin enabled. It forwards controls and keeps the frame inert.

| Direction | Message | Meaning |
| --- | --- | --- |
| Game → browser | `ready` | Include `protocol`, `engine` and optional capabilities above. Send `error` for startup failure. |
| Browser → game | `preview` | Draw `pose` with optional `bounds`. While `paused`, reuse a still view and keep sending frames. No movement or player access. |
| Browser → game | `activate` | Start at `pose` with `doors`, optional `reset`, `player` and `bag`. |
| Browser → game | `input` | Read axes, yaw, pitch, FOV, `action`, `inspect`, `paused` and `occluded`. |
| Browser → game | `doors` | Replace local geometry, traversable IDs in `open` and visible cutout IDs in `views`. |
| Game → browser | `frame` | Return `pose`, boolean `active` and optional `stats` and `action` label. First preview frame opens the door. |
| Game → browser | `cross` | Send `door` and `pose` once. Wait for `stay` with corrected pose, or a new visit. |
| Browser → game | `suspend` | Stop drawing, clear controls and forget player information. |
| Game → browser | `register` or `remove` | Supply a `door` definition or its `id`, respectively. |
| Browser → game | `player` | Replace `player` and `bag` after a permission, profile or inventory change. |
| Game → browser | `request` | Supply integer `id`, `method` and `args` while active. |
| Browser → game | `response` | Match `id` and read either `value` or `error`. |

Echo the browser’s integer `visit` in frames, crossings and requests. A later visit invalidates previous input and pending requests. The reference client waits up to 60 seconds for startup and 20 seconds between frames while visible. Send finite values, pitch within ±π/2, FOV from 20 to 135 and positions less than 10,000 m from the origin. See [Peer](browser/peer.js), [Navigation](browser/navigation.js) and the [geometry helpers](sdk/geometry.js).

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

Declare only the permissions you need. `door.connect()` opens a consent request in response to a player choice. A decline can return `null`. A successful grant is scoped to this game origin. The browser never sends an account session or wallet to a game. Use `door.ticket()` when your own server requires verified identity.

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
