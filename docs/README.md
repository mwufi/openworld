# Build with Door

Door lets a player walk from one web game into another. Keep your engine, hosting and rules. Both games run on the player’s device. The Door browser lines up their cameras and hands over control.

[Protocol](../PROTOCOL.md) · [For coding agents](llms.txt) · [Player services](../examples/player-service/README.md) · [Community roadmap](../ROADMAP.md)

[What Door can learn from Roblox](platform.md) maps an open platform to 54 testable requirements. Explore them in the [local guide](http://localhost:8080/docs/platform/) or try the [player-built market](../examples/market/) with Three.js or Unreal Data Table rows.

[What Door could give an AI-built game](ai-games.md) compares WeChat Mini Games and Roblox and sketches a challenge that two people could play at different times.

## Pick the smallest integration

| Goal | Start here |
| --- | --- |
| Add Door to an existing JavaScript or TypeScript game | [Download the SDK](http://localhost:8087/sdk/door.tgz) from your local stack. Run `npm install ./door.tgz` in the game and follow the [examples](../sdk/). |
| Let a friend or agent build a district | Open [Workshop](http://localhost:8087/). Download a Three.js kit or Unreal rows. [Invite a builder](../examples/workshop/) and review one proposed change. |
| Show a preview on unsupported devices | Declare [requirements and preview media](../PROTOCOL.md). Try the [Night Market](http://localhost:8088/p/market/) sample. |
| Link from a Door game | Add `{ "id": "race", "href": "http://localhost:8083/#start" }` to its doors. Draw an arch at that position. |
| Link an ordinary page | Add `"mode": "link"` to the exit. The player confirms before the page opens in a new tab. |
| Receive travelers | Start with the [manifest](../examples/hello/.well-known/door.json), [runtime](../examples/hello/play/index.html) and [hosting guide](../PROTOCOL.md#host-a-world). |
| Let players sign in on your site | Use the [login helper](../sdk/login.js) and [verify tickets on your server](../examples/player-service/README.md#for-an-existing-game-backend). |

## Try a fourth game

Use Docker Compose and Node 24. In a terminal, run

```sh
git clone https://github.com/mwufi/openworld.git
cd openworld
docker compose up --build --wait
npm run example
```

Open the [test track in Door](http://localhost:8080/#visit=http%3A%2F%2Flocalhost%3A8085%2F). Turn with **T**, hold **W** to enter Neon Rally, release **W**, then repeat to return. Rally has no reference to the test track. Door remembers the way back.

## Make your own game

In the [local guide](http://localhost:8080/docs/start/#manifest), enter a name and exit URL, then choose **Download this game**. Extract the ZIP and run `node serve.mjs` in its folder. The files include the renderer, adapter, manifest and a local server. Everything runs on your machine.

From a checkout you can also create a new folder without installing packages.

```sh
npm run create:world -- ../pier
node ../pier/serve.mjs
```

Visit [localhost:8086](http://localhost:8086/) and choose **Open in Door**. Hold **W** to cross, then turn with **T** and walk back. Edit `play/main.js` to change movement or `play/draw.js` to change the renderer. To use a manifest downloaded from the guide, pass its path after the new folder name.

To preview the docs alone, open `docs/index.html`. For ZIP generation too, run `npm ci && npm run build:guide` and open `dist/guide/index.html`.

## Check your game

In another terminal at the repository root, run `npm run check:world -- http://localhost:8086/#pier`. Substitute your game’s URL. The checker tests discovery, entrance names, embedding headers and preview sizes. For a trusted local game, run `npm ci` and add [`--play`](../PROTOCOL.md#test-a-local-game) to enter and return automatically in a fresh Chromium profile. Use the printed link to check the visuals yourself.

[Share a test case](https://github.com/mwufi/openworld/issues/new) with the engine and browser versions, expected result and actual result. Remove access tokens, invites and personal data. See [CONTRIBUTING.md](../CONTRIBUTING.md) to send a fix.
