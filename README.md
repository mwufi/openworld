# Open World

A doorway connects a Three.js village to a Godot sky garden. Each game is a separate website. Give the coast the garden’s URL and you can see through the arch, walk in, fly and bring a star home. Both engines render on your device.

[Connect your own game](PROTOCOL.md)

## Run both worlds with OrbStack

Start OrbStack, then run these commands in Terminal. Docker Compose builds both games and serves them in the background. You only need Git and OrbStack on your Mac.

```sh
git clone https://github.com/mwufi/openworld.git
cd openworld
docker compose up --build --wait
```

Open [the coast](http://localhost:8080/) and hold **W** to walk through the arch. It already points to [the garden](http://localhost:8081/), which also works on its own. The first build downloads about 1.36 GB for Godot and its export templates. Docker caches them for later builds.

- Run `docker compose down` to stop both sites.
- Run `docker compose up --build --wait garden` or `docker compose up --build --wait coast` to build and start just one. Press **L** on the coast to connect a different game.
- If the ports are busy, use `COAST_PORT=9080 GARDEN_PORT=9081 docker compose up --build --wait` and open [localhost:9080](http://localhost:9080/). The door follows the new garden port.

## Try it without building

Sign in to GitHub, open the latest successful [build](https://github.com/mwufi/openworld/actions/workflows/round-trip.yml) and scroll to **Artifacts**. Download and extract **OpenWorld** to play, or **Walkthrough** for a recording and screenshots.

- **Play offline** by opening `Doorway.html` in a browser with WebGL 2.
- **Try two independent sites** by extracting `OpenWorld-sites.zip` and running `python3 serve.py --open` in the extracted folder. On Windows, use `py serve.py --open`. The launcher picks two free local ports and opens the coast with the garden URL already filled in.

## Build from source

Use Node.js 22.13 or newer, a POSIX shell and [Godot 4.7.2](https://godotengine.org/) with matching web export templates. Set `GODOT` if your editor binary has a different name. Python 3.7 or later runs the local launcher.

```sh
npm ci
npm run build
python3 tools/serve.py --open
```

You can also open the generated `dist/Doorway.html` in a recent browser with WebGL 2. That convenience copy embeds both sites, including the WebAssembly runtime. Use the two-site launcher to test hosting and origin boundaries.

## Try the same controls in each world

1. Press **E** on the coast to switch to the blueprint. The garden stays in color. Press **V** to bring up a travel pass. Type on it, select text or change its tint. Press **Enter** after typing.
2. Hold **W** to cross the arch. With inspection on, the pass gives way to a Godot pinball table. **E** drops crystals into the 3D garden and adds four balls to the 2D table.
3. Press **V** to put the table away. Walk into the star, rise with **Space**, then descend with **Shift**. Press **T** to turn around and walk home. The coast remembers blueprint mode. You keep the star and lose flight.
4. Press **L** or click the link icon to see each origin and the live renderer or physics counts. Open the destination on its own to try it without the coast.

Use **WASD** to walk, drag to look, and press **R** to restart. On touchscreens, use the joystick and swipe to look. The cube button toggles inspection.

## Point an arch at another game

Build and deploy either directory on its own. The two outputs can go to different providers.

| Site | Build | Publish |
| --- | --- | --- |
| Azure Coast | `npm ci && npm run build:coast` | `dist/coast/` |
| Sky Garden | `sh tools/export.sh` | `dist/garden/` |

The coast build requires no Godot installation. The garden export requires no Node installation. Each site serves all its own assets. Allow embedding on the garden host and serve `.wasm` files as `application/wasm`.

Paste the game page URL into **World URL** on the coast or share a link like this one.

```text
https://coast.example/?door=https%3A%2F%2Fgarden.example%2F
```

You can set `VITE_DOOR_URL` when building the coast to give it a default destination. The query parameter takes precedence. Pressing **Connect** loads a new world without rebuilding or reloading the coast.

A plain Godot web export needs an adapter. The [protocol guide](PROTOCOL.md) describes how to map camera poses into your level, receive controls and report the exit. [garden/doorway.js](garden/doorway.js) speaks the protocol. [garden/game.js](garden/game.js) connects it to GDScript.

## What the demo verifies

The coast creates a sandboxed iframe at the destination URL and transfers a message port to that origin. The games exchange camera poses, movement, actions and a star pickup. [The coast](src/portal.js) projects the arch into screen coordinates and uses a CSS polygon to clip the far view. The canvases swap places as the camera crosses the threshold. No video or pixel buffers cross the link.

The [travel pass](src/css-exhibit.js) uses Three.js CSS3DRenderer to position real HTML inputs. A fragment shader alone can’t create a browser selection, focus an input or open a native color picker. The [Godot table](godot/viewport_exhibit.gd) runs a separate World2D with RigidBody2D collisions inside a SubViewport. Godot maps the texture onto a 3D quad while [RigidBody3D crystals](godot/crystal_shower.gd) bounce in the surrounding world. The counts come from the engines. Another program could imitate the appearance. To check which engine produced it, open your browser’s Network panel and look for `world.wasm` and `world.pck` on the garden’s origin. You can also inspect the pass in the coast’s DOM.

This prototype keeps both runtimes resident and uses a clear opening because they don’t share a depth buffer. The views may lag each other under load. Movement and scenery collisions are simplified. The star is session-local. Engine labels and pickups are reported by the game, so only connect games you trust.

## Check the build

- `npm test` covers portal projection, movement, URLs, message ordering and exit validation.
- After building, `npm run test:browser` walks between two sites and checks standalone Godot play. `npm run test:offline` loads the single HTML document into an offline tab. Set `CHROMIUM_PATH` if Chromium is outside the usual locations.
- `npm run bundle` generates the two static sites, offline HTML and a launcher ZIP. It requires the `zip` command.
- `npm run tour` records the two-site walk to `previews/walk.mp4` with Chromium and FFmpeg at 20 fps. Set `CHROMIUM_PATH` if your browser isn’t at `/usr/bin/chromium`. Use `PREVIEWS=1 npm run test:browser` for screenshots.
