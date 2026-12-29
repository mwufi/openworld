# Examples

Games and services built on [the Door protocol](../PROTOCOL.md). Nothing here is required to use Door. Read them for ideas, copy from them, or run them all together.

## Start here

| Example | What it shows |
| --- | --- |
| [starter/](starter/) | The smallest complete game. `npm run create:world -- ../pier` makes your own copy. |
| [hello/](hello/) | An independent test track with a walkable exit and an ordinary link. Run it with `npm run example`. |

## Games

| Example | Engine | What it shows |
| --- | --- | --- |
| [garden/](garden/) · Sky Garden | Godot | Connecting a WebAssembly engine, with flight that stays behind when you leave |
| [coast/](coast/) · Azure Coast | Three.js | Depth-correct openings, saved progress and a lighthouse to climb |
| [rally/](rally/) · Neon Rally | Canvas 2D | A 2D game behind a 3D doorway, plus [sign-in on an ordinary page](rally/club/) |
| [2048/](2048/) · 2048 | Plain web page | An existing game by someone else, made walkable without changing its files |
| [market/](market/) · Night Market | Three.js | A city block that players can rearrange |
| [range/](range/) · Cork Range | Canvas 2D | A shooting gallery for the [mouse and action controls](../PROTOCOL.md#ask-for-more-controls). Run it with `npm run example:range`. |
| [two-worlds/](two-worlds/) | Three.js and Godot | The original demo and its older v1 protocol |

## Optional services

| Example | What it does |
| --- | --- |
| [accounts/](accounts/) | A game server that signs players in with Door and keeps their stats in its own database. Copy its middleware into your game. |
| [player-service/](player-service/) | Sign-in, cloud saves, keepsakes, scores and parties. Travel and local play work without it. |
| [workshop/](workshop/) | An editor and server that let a friend or a coding agent propose changes to a district, which you review and publish |

[tools/](tools/) and [tests/](tests/) hold the scripts and checks for the examples above.

## Run everything

You need Git and Docker, or OrbStack on a Mac. The first build downloads about 1.36 GB for Godot and its web templates.

```sh
git clone https://github.com/mwufi/openworld.git
cd openworld
docker compose up --build --wait
```

Open [Door](http://localhost:8080/) in a browser with WebGL 2 and hold **W** through both arches. The [developer site](http://localhost:8080/docs/) runs alongside it.

| Start anywhere | E | V | Try this |
| --- | --- | --- | --- |
| [Sky Garden](http://localhost:8081/) | Crystal rain | Pinball table | Fly with Space and descend with Shift. Pick up the star on the way out. |
| [Azure Coast](http://localhost:8082/) | Blueprint or lift | Travel pass | Follow the blue tiles to the harbor, find two prisms and ride up to the lighthouse gallery. |
| [Neon Rally](http://localhost:8083/) | Boost | Top runs | Collect gold gems and dodge barriers. Finish the race for a cup. |
| [Night Market](http://localhost:8088/p/market/) | Festival | — | Collect three gems and walk through the far door to Rally. Edit the block in [Workshop](http://localhost:8087/). |

Drag to look, steer with **A** and **D**, and press **T** to turn around. **L** opens the address bar, **H** shows controls, **R** restarts the current game and **I** shows the frame rate. On a phone, use the stick to move and drag the view to look.

- **Keepsakes.** After picking up the garden star, press **B** in Rally and choose **Review sharing**. Share your keepsakes and the star appears on the car.
- **Profile.** **P** opens your profile, where you can create an account with a passkey or an Ethereum wallet. Guest progress stays in that browser on that site.
- **Parties.** **M** starts a private party. Members see each other's names and locations and can follow each other into games. Each game still runs its own multiplayer.

## Run part of it

Run `docker compose up --build --wait rally` for just the race, or `workshop` for the editor and market. If a destination is offline, its door stays closed.

Set `BROWSER_PORT`, `GARDEN_PORT`, `COAST_PORT`, `RALLY_PORT`, `API_PORT`, `WORKSHOP_PORT` or `MARKET_PORT` before building to change ports. `docker compose down` stops everything. Player data stays in the `players` volume and district history in `districts`.

Without Docker, `npm run demo` builds and serves the coast and the race with Node 24 and Python 3. To include the garden, install Godot 4.7.2 with matching web templates and run

```sh
npm ci
npm run build:sites
npm run preview:sites
```

## Host the games yourself

Publish each folder under `dist/sites/` on its own origin, including hidden files. The build accepts `BROWSER_ORIGIN`, `GARDEN_ORIGIN`, `COAST_ORIGIN`, `RALLY_ORIGIN` and `API_ORIGIN` as full origins without trailing slashes. Set `DOOR_GUEST_ONLY=1` to build without sign-in and parties. The [player service](player-service/) and [Workshop](workshop/HOSTING.md) are configured separately.

## Share a district offline

`npm run pack:creator` writes `dist/Door-creator-kit.zip`. It has an offline editor, a playable sample, the SDK, two starters and Unreal Data Table rows. A friend needs only a browser to edit a district and send it back. See the [Workshop guide](workshop/).

## Check a change

`npm test` covers the examples' game logic along with the protocol. The services have their own tests, and Workshop needs FFmpeg with libx264.

```sh
npm ci --prefix examples/player-service && npm test --prefix examples/player-service
npm test --prefix examples/accounts
npm ci --prefix examples/workshop && npm test --prefix examples/workshop
```

The rest drive a real browser against the running Compose stack.

| Area | Commands |
| --- | --- |
| Travel between games | `npm run test:network`, `test:occlusion`, `test:links`, `test:device`, `test:coast` |
| Player service | `npm run test:identity`, `test:login`, `test:party`, `test:accounts` |
| Workshop and market | `npm run test:workshop`, `test:market`, `test:creator` |
| Developer site | `npm run test:guide` |
| Frame rate | `npm run bench` |

[Rendering checks](../docs/rendering.md) explains how the screenshot and frame-rate tests work.
