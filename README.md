# Open World

Walk from a Godot garden through a Three.js village and into a Canvas 2D race. Or give a friend one block of a city to build, approve their edit and play the finished district. **Door** connects independently hosted games. Each game owns its code, controls and rules. Your device runs the games locally. A live doorway carries camera and input messages.

[Build with Door](docs/) · [Workshop](workshop/) · [For agents](docs/llms.txt) · [Community roadmap](ROADMAP.md) · [Protocol guide](PROTOCOL.md) · [Player services](api/README.md)

If you’re picking up the project, [start with Door’s goals, research and first integration test](HANDOFF.md).

Read [what Door can learn from Roblox](docs/platform.md), browse the [local requirements explorer](http://localhost:8080/docs/platform/) or try the [night market example](examples/market/) for a player-built part of a game.

Door's SDK and game starter code use the [MIT license](sdk/LICENSE). See [which files that covers](LICENSING.md).

## Run Door with OrbStack

Start OrbStack and run these commands in Terminal. You only need Git and OrbStack on your Mac.

```sh
git clone https://github.com/mwufi/openworld.git
cd openworld
docker compose up --build --wait
```

Open [Door](http://localhost:8080/) in a browser with WebGL 2. The [developer site](http://localhost:8080/docs/) runs alongside it with a quickstart, manifest builder and roadmap. Hold **W** through both arches. Drag to look, use **A** and **D** to steer and press **T** to turn around. Hold **W** again to return.

| Start anywhere | E | V | Try this |
| --- | --- | --- | --- |
| [Sky Garden](http://localhost:8081/) · Godot | Crystal rain | Pinball table | Fly with Space and descend with Shift. Pick up the star on the way out. |
| [Azure Coast](http://localhost:8082/) · Three.js | Blueprint or lift | Travel pass | Find two prisms and ride up to the lighthouse gallery. |
| [Neon Rally](http://localhost:8083/) · Canvas 2D | Boost | Top runs | Collect gold gems and dodge barriers. Finish the race for a cup. |
| [Night Market](http://localhost:8088/p/market/) · Three.js | Festival | — | Collect three gems and walk through the far door to Rally. Edit the city block in [Workshop](http://localhost:8087/). |

To explore Azure Coast, start on its site or turn left halfway between the arches as you arrive from the garden. Follow the blue tiles to the harbor. Walk up to the prisms on the pier and at the market clock. Follow the compass past the café, cross the bridge and press **E** on the lift to light the beacon at sunset. Step back onto the lift and press **E** to ride down. Your prism and beacon progress saves in this game. The lighthouse keepsake appears in your bag.

**L** opens the address bar. **H** shows controls. **R** restarts the current game. **I** shows the frame rate. On a phone, use the stick to move and drag the view to look around.

You can start on any of the game sites as a guest. Each includes a copy of the viewer. Crossing a door changes the fragment of the current URL, so you stay on the same site and Back works. Copy link shares the game and entrance. A localhost link only works on the computer running the demo.

If you only want to play as a guest, download **OpenWorld** from a [successful build](https://github.com/mwufi/openworld/actions/workflows/round-trip.yml). Extract the included `Door-sites.zip` and run `python3 serve-sites.py --open` in that folder. This version has all three games and local progress. Use Compose for sign-in and parties.

## Add a player-built district

**For a friend without Docker**, [download the offline editor](http://localhost:8087/p/market/builder.html) from your running Workshop and send them that one HTML file. They can choose **Layouts → Neon Heights** or **New district** and use **Play in 3D → Save HTML** to send you a game. To keep editing together, ask for their **Save layout** file and import it from **My projects**.

For a developer, run `npm ci` and `npm run pack:creator` in the repository with Node 24. Share `dist/Door-creator-kit.zip`. It includes the offline editor, playable Neon Heights, the SDK, a Pier starter, a Three.js district and Unreal Data Table rows. It builds from the sample layouts without reading live projects or keys.

1. Open [Workshop](http://localhost:8087/). Choose **My projects → Neon Heights** to start with a neon city, **Night Market** for a street festival or **New district** to define your own grid, pieces and budget. Choose **Create project** and back up your owner key in **Project settings**.
2. Choose **Share & invite → Offline file** to send a friend an editor that works without Docker. They send back a proposal. On a [shared host](workshop/HOSTING.md), an invite link can limit a friend or coding agent to the layout or just the sign.
3. Open **Review → Import proposal**. Choose **Play in 3D** to walk through the proposal before publishing. **Save HTML** gives a friend a single offline game. **Play live** opens the approved version. **History** can restore an earlier one.
4. Choose **Use in a game → Download game kit**. Copy the `door` folder into an existing Three.js game with lights and a floor.

```js
import { createDistrict } from './door/three.js'
scene.add(await createDistrict())
```

The game checks for approved changes at startup and falls back to its bundled release. The kit also includes an offline 3D preview and [Unreal Data Table rows](examples/market/#prepare-rows-for-unreal). For custom pieces, publishing from an agent, storage, backups and versioning, see [Workshop](workshop/) and its [open HTTP contract](workshop/PROTOCOL.md). Only need the editor and the market? Start `docker compose up --build --wait workshop`. Add `rally` to race through the exit.

Want to send friends a game of their own? Choose **Export playable site** to package a complete static game with an optional exit to another URL. [Run it locally or host it independently](workshop/#give-your-market-its-own-url). [Neon Heights](examples/market/neon-heights.json) shows the entire input file for a custom district.

Choose **History → Download history** to [move every published version](workshop/#take-your-history-with-you) to another Workshop or store it in Git. The file excludes private notes, invitations and project keys.

## Take something with you

After picking up the garden star, open **B** to check your keepsakes. In Rally, press **B** and choose **Review sharing**. Check **See all my keepsakes** and save. The star appears on the car. Revoke access and it disappears. Rally decides what the star does. The player’s ability to fly stays in the garden.

- Guest progress stays in that browser on that site. The [Door client](http://localhost:8080/) also lets you create an account with a passkey or sign in with an Ethereum wallet. A wallet on Base works without payment or an on-chain transaction.
- **P** opens your profile. Under **Playing now**, choose what the game can use. Check the site address before granting access. Select a connected game to change or revoke access. Each connected game origin gets a different player ID. A game can use [Sign in with Door](http://localhost:8083/club/) on its own website.
- Press **M** to start a private party. Try joining from a second tab. Party members share their display names, colors and locations and can follow each other into games. This is presence only. Games still run their own multiplayer simulations.

The [player service](api/README.md) runs locally on port 8084. It’s optional for travel and local play. Sign-in, cloud saves, shared scores and parties need the service. This repo contains a self-hosted reference implementation.

## Connect another game

A regular link is enough to send a player somewhere. For a JavaScript or TypeScript project, [download the SDK](http://localhost:8087/sdk/door.tgz) from the running stack, put it next to `package.json` and run `npm install ./door.tgz`. You can also build the same file with `npm run pack:sdk` in a Node 24 checkout. Keep the archive, lockfile and MIT notice with your project. The [SDK guide](sdk/) covers Three.js, sign-in and shared districts.

```js
import { doorURL } from '@mwufi/door'
const rally = doorURL('http://localhost:8083/#start')
play.onclick = () => window.open(rally, '_blank', 'noopener,noreferrer')
```

For plain JavaScript, copy [links.js](sdk/links.js) and its [notice](sdk/LICENSE) and import from `'./links.js'`. Pass a viewer origin as a second argument to open a compatible game inside your preferred Door client. Unreal's **Launch URL** node can open the same link. Use public URLs only. The viewer link, bookmarks and Copy link keep the entrance and drop any query string. Each game can still have its own private sign-in flow.

If your game already uses the Door adapter, add a walkable exit.

```js
door.addDoor({ id: 'race', href: 'http://localhost:8083/#start' })
```

Draw an arch at the exit and walk through it. Door discovers the destination and offers a route back. To make a new game walkable, publish a small manifest and connect the camera and input loop. You can also link to ordinary web games with a confirmed new-tab handoff.

- [Build a game](docs/#make-your-own-game) in the [local guide](http://localhost:8080/docs/start/#manifest) or run `npm run create:world -- ../pier` with Node 24 and then `node ../pier/serve.mjs`. Visit [localhost:8086](http://localhost:8086/) and choose **Open in Door**.
- [Doorway v2](PROTOCOL.md) covers hosting, engine integration, transparent openings and the message protocol.
- [Device requirements](PROTOCOL.md#tell-a-visitor-what-the-game-needs) let a game request WebGL 2, WebGPU, WebAssembly or hardware acceleration. Visitors can watch a clip before loading the engine. [Record a preview](PROTOCOL.md#record-a-preview) of your own game with Chromium and FFmpeg.
- [Test track](examples/hello/play/index.html) is an independent game. Run `npm run example` with Node 24 and paste `http://localhost:8085/` in Door. Run `npm run check:world -- http://localhost:8085/` to check its manifest, headers and media. After `npm ci`, add [`--play`](PROTOCOL.md#test-a-local-game) to walk into a trusted local game and back in Chromium.
- [Player API](api/README.md) covers passkeys, optional wallet login, OAuth with PKCE, game tickets and saves. [Backend verification](api/examples/verify.js) maps a verified identity to your own player record.
- The [original two-game demo](docs/legacy.md) and its [v1 protocol](docs/doorway-1.md) remain available, including the single-file offline build.

## Run the pieces separately

The first Docker build downloads about 1.36 GB for Godot and its web templates. Later builds reuse that layer. Run `docker compose up --build --wait rally` for just the race. If a destination is offline, its door stays closed. Start the missing service and select the door’s retry prompt.

Set `BROWSER_PORT`, `GARDEN_PORT`, `COAST_PORT`, `RALLY_PORT`, `API_PORT`, `WORKSHOP_PORT` or `MARKET_PORT` before building to change links and ports. For example, `BROWSER_PORT=9080 docker compose up --build --wait` puts Door at [localhost:9080](http://localhost:9080/). Run `docker compose down` to stop everything. Player data stays in `players` and project history in `districts`.

For a source build without Docker use Node 24, Godot 4.7.2 with matching web templates and Python 3.

```sh
npm ci
npm run build:sites
npm run preview:sites
```

For independent hosting, publish each folder under `dist/sites/` on its own origin, including hidden files. The build accepts `BROWSER_ORIGIN`, `GARDEN_ORIGIN`, `COAST_ORIGIN`, `RALLY_ORIGIN` and `API_ORIGIN` as full origins without trailing slashes. Configure the provider separately. The [launcher](tools/serve-sites.py) is for localhost builds. Set `DOOR_GUEST_ONLY=1` to build without sign-in, parties or links to the account service. `npm run bundle` packages that edition and the original two-game demo.

## Verify a build

Use Node 24 and `npm ci` for the client and SDK. Run `npm ci --prefix api && npm test --prefix api` for player services. For Workshop tests use `npm ci --prefix workshop && npm test --prefix workshop` and FFmpeg with libx264. With Compose running, use Chromium or set `CHROMIUM_PATH`.

```sh
npm test
npm run test:world
npm run build:workshop && npm ci --prefix tests/sdk && npm run test:sdk
npm run test:record
npm run check:workshop -- http://localhost:8087/v1/projects/market examples/market/kit.json --media
npm run test:workshop
npm run test:market
npm run test:device
npm run test:network
npm run test:occlusion
npm run test:links
npm run test:guide
npm run test:coast
npm run test:identity
npm run test:login
npm run test:party
npm run bench
```

[Rendering checks](docs/rendering.md) explain how the screenshot and frame-rate tests work. The client and games run on independent clocks, so fast turns can still expose a frame of lag. The current protocol handles a shared arched entrance and one level of live previews. Collision, authority and anti-cheat stay with each game. Treat demo scores and ordinary keepsakes as player-reported.
