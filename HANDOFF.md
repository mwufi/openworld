# Door goals and handoff

**Someone who builds a single-player game in a day should be able to connect it to a friend’s game that evening.** Imagine putting a door to an independently hosted racing game in your city. Or inviting a friend or their coding agent to build the market next to the door. Neither developer should have to switch engines or run a multiplayer server.

The goal is an open protocol with a useful first browser and optional services. Other teams should be able to build their own clients and providers. Our [next milestone](ROADMAP.md) is a compatible game hosted by another team. A player should be able to paste its URL into an unchanged Door browser and walk in.

## What should stay true

- **Players can start anywhere.** Open a normal game URL as a guest. The reference games run locally. The viewer keeps its origin and changes the `#visit=` fragment so Back works. Travel needs no account, wallet, chain or central registry.
- **Each game sets its own rules.** You can fly in Sky Garden. You can’t take flight into Neon Rally. A star can appear on your car if you share it and Rally accepts it. A preview grants no access to your account.
- **Developers can start small.** Point a door at a compatible game by URL. Ordinary links open after confirmation. To receive visitors on foot, serve `.well-known/door.json` and connect the camera and input loop. See the [protocol](PROTOCOL.md), [SDK](sdk/README.md) and [browser](browser/).
- **Services are optional.** The [player service](api/README.md) offers per-game identities, saves, keepsakes, casual scores and party presence. Each game still runs its own simulation. [Workshop](workshop/README.md) lets trusted builders propose layouts and signs as data. The owner reviews, publishes and can roll back. Games can bundle a release and use the [HTTP API](workshop/PROTOCOL.md) to check for updates.

## Run the reference implementation

From the repository root with Docker Compose or OrbStack, run `docker compose up --build --wait`. Open [Door](http://localhost:8080/), hold **W** through Godot → Three.js → Canvas and press **T** to turn around. Try [Workshop](http://localhost:8087/) and the [developer guide](http://localhost:8080/docs/). These are local services.

For the offline creator kit, use Node 24. No Docker is needed.

```sh
npm ci
npm test
node tools/check-study.mjs
npm run pack:creator
```

Open `dist/Door-Workshop.html` or unpack `dist/Door-creator-kit.zip`. The Unreal export supplies Data Table rows. Testing them in a native project is still open. [MIT covers the SDK and listed starter files](LICENSING.md).

## What to try next

1. Use the [agent guide](docs/llms.txt) to connect a game **outside this repo**. For a rehearsal, run `npm run create:world -- ../pier` in a fresh checkout and `node ../pier/serve.mjs` in another terminal.
2. With Chrome or Chromium installed, run `node tools/check-world.mjs http://localhost:8086/#pier --play --json`. Use `--play` only for trusted local builds. The checker tests reported camera poses, entry and return. Inspect the visible doorway and collision yourself.
3. In [Door](http://localhost:8080/), press **L**, paste the game URL and press **Enter**. In Pier, hold **W** to reach Rally. Turn with **T** and walk back. Try **Copy link** in a fresh browser profile. Take the destination offline and check that the source stays playable.
4. Record setup time, game files changed and the first undocumented assumption. Fix the smallest obstacle and add a regression test. A starter run is a rehearsal. Independent adoption still needs an outside creator.

## Where the ideas came from

- The [roadmap](ROADMAP.md) separates playable features from proposals. Next come independent games, portable districts, joining friends and alternative providers.
- The [WeChat and Roblox comparison](docs/ai-games.md) proposes shareable challenges for AI-built games.
- The [Roblox study](docs/platform.md) links [54 requirements and acceptance tests](docs/platform/requirements.json) to 122 citations. Its status labels describe [Door before Workshop](https://github.com/mwufi/openworld/tree/30fc6ddd37bf4259dd86425e958774b6c5aa4137). The [API inventory](docs/platform/cloud.json) counts 1,264 Roblox operations. Check current Door support in the code and tests.
