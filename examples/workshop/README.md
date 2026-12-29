# Door Workshop

Let a friend or an agent build a block of your city. You choose the pieces and where players can walk. Your friend edits a layout or draws a sign. You decide what goes live. The game picks up approved changes the next time it loads.

[Open Workshop](http://localhost:8087/) · [Play Night Market](http://localhost:8088/p/market/) · [HTTP contract](PROTOCOL.md) · [Host a service](HOSTING.md) · [OpenAPI](http://localhost:8087/openapi.json) · [For agents](http://localhost:8087/llms.txt)

## Try it with a friend

With OrbStack or Docker running, start from the repository root.

```sh
docker compose up --build --wait
```

1. Open [Workshop](http://localhost:8087/). Move a stall with the eraser and the piece palette. Click **Test walk** to watch the shortest route. The editor explains blocked paths, overlaps and overspending.
2. Choose **Make a copy** and name your project. Its first version is public. Use **Project settings → Download owner key** and store the file privately. Your browser keeps a copy. Anyone with the key can publish or delete this district.
3. Choose **Share & invite**. Pick the option that fits where your friend is playing.
4. In **Review**, compare **Live** with **Proposed**, including any artwork. Choose **Play in 3D** to walk through the selected version before deciding. Then choose **Publish** or **Decline**. Publishing closes existing invites. Older proposals need a fresh review.
5. Open **Play live**. In Night Market, collect three gems and walk through the far arch into Neon Rally. Press **T** and walk back. Reload an already open game to see a new release. Use **History** to restore an earlier version as a new release.

| Where your friend is | What to share |
| --- | --- |
| Another computer, with no server of their own | **Offline file** sends an HTML editor. They open it in a browser, make changes, choose **Save proposal** and send the JSON back. Use **Review → Import proposal**. |
| Same computer or a shared HTTPS service | **Invite link** lets someone propose one change in 24 hours. Choose layout, a specific texture or both. Try it in a private window. |
| They only want to play | **Play link** opens the approved market with no edit rights. A localhost link works only on the machine serving it. **Use in a game** also gives you a 3D preview that opens offline. |

An offline file contains the public district and no credentials. A person who receives it can edit any part of the file. The owner imports, validates and reviews it as a new proposal. Use an online invite when you need the server to enforce a narrow edit permission. Only open HTML files from people you trust.

If an invite expires during editing, choose **Download draft** or **Save proposal file** before closing the tab. Send that file privately to the owner. An owner who sees **Save earlier draft** after someone publishes can use the same **Review → Import proposal** flow. Importing a draft never publishes it.

If the connection drops while you’re creating a project or importing history, reconnect and reload the same tab. Workshop checks whether the project was saved, even if your one-use invite now says it was used. If you closed the tab, open **My projects** in the same browser and choose **Check for** beside the project name. Keep your browser data until you’ve downloaded the owner key. Check again before creating another copy.

Recovery needs browser storage and a Workshop that supports it over HTTPS or localhost. On older services or with storage blocked, save the owner key as soon as you receive it. A lost reply in that case can leave you without access.

If you need to replace an owner key, open **Project settings → Replace owner key**. This closes all invites and deletes pending proposals. The browser saves the replacement before requesting the change. If the connection drops, reopen the project in the same browser once you’re online. Keep your browser data until you’ve downloaded the working key. Replace any old key files you use on other devices or with the CLI.

## Review two builders’ work together

Imagine your friend paints a sign while an agent moves a stall. After publishing the stall, open your friend's proposal and select **Combine with v8** if 8 is now live. Compare **Live** with **Combined**, try the result in 3D and decide whether to publish it. **View original proposal** returns to the file your friend submitted. An older offline proposal goes through the same checks when you import it.

If both builders moved the same stall, changed the same sign or blocked the last walking route together, the live version stays in place. Send a new invite based on the current version. See the [merge rules](PROTOCOL.md#combine-independent-edits).

## Playtest before publishing

**Play in 3D** opens the version on the board, including unsent changes, a proposal, or an old release. Walk with **WASD**, drag to look and press **E** to switch the lights. On a phone, move with the stick and tap **Festival**. Collect all three gems to finish.

The playtest uses the same Three.js scene and collision rules as the live game. It runs locally with no exits, remote assets, sign-in, saves or rewards. **Save HTML** makes a single playable file that works offline in a WebGL 2 browser. It includes the visible layout and sign. Keep a private draft private unless you mean to share it.

**Play live** always opens the latest approved market. Choose it to try an actual crossing. Other kits and devices without WebGL 2 can use **Test walk** to check the path on the grid.

## Use it in your own game

Already have a JavaScript or TypeScript game? **Use in a game → Web & API → Download SDK** gives you the [MIT-licensed SDK](../../sdk/). Save `door.tgz` next to `package.json` and run `npm install ./door.tgz`. Import `loadDistrict` from `'@mwufi/door'` and supply your game's trusted kit rules. Use `plotGroup` from `'@mwufi/door/three'` to place your own models.

Select **Use in a game → Download game kit**. Open `Preview.html` to orbit the approved layout offline. In a Three.js game, copy the `door` folder into your source tree and add two lines to scene setup.

```js
import { createDistrict } from './door/three.js'

scene.add(await createDistrict())
```

The market includes local models and an optional sign. Your scene supplies lighting, ground and physics. The loader reads the current release, checks it against the kit you shipped and uses the packaged layout if the service is unreachable or incompatible. Pass `{ source: 'bundled' }` for zero requests or `{ source: 'pinned' }` to request the exact version from the download. Use HTTPS for a public game and provider.

- **Any web engine** can call `readDistrict()` from `door/district.js`. It returns placements in meters, rotation in quarter turns, route cells and approved textures. No engine dependency.
- **Unreal** can import `Unreal.json` into a Data Table. The [example](../market/#prepare-rows-for-unreal) explains units and heading. It’s a data export. Map IDs to local Actors and test the result in your project.
- **A new kit** starts in **My projects → New district**. Set the grid, tile size, budget, piece sizes and prices. **Save JSON** keeps the design on your computer. **Continue** lets you check the name before publishing the first version. To start with buildings already in place, save [Neon Heights](../market/neon-heights.json) and choose **My projects → Import a district**.
- **Custom models** belong to the game. Pass a local `factories` map to `createDistrict`. The downloadable kit and Unreal rows use your tile size. The built-in walkable game uses two-meter tiles and draws neon buildings at each footprint. It displays the `sign` texture when present.
- **A separate game** needs only a public link. Attach [`linkZone`](../../sdk/three.js) to a mesh or use [Doorway v2](../../PROTOCOL.md) for a live view and a walkable return.

## Give your market its own URL

Choose **Use in a game → Export playable site** on a published district. The zip contains a complete game, a guest viewer, your approved layout and sign, and preview media. It keeps running after Workshop goes away. No project keys, proposal notes or account details go into the export.

**Play live** and the site export place the entrance on the bottom row and the exit on the top row. **New district** sets that up for you. If an imported kit has interior gates, use **Play in 3D** and **Save HTML** for a private walk or add the kit to your game.

Leave the exit blank to accept incoming travelers. Or paste a friend's public game URL, including an optional entrance like `#pier`. Choose **Walk through** for Doorway v2 or **Ask before opening a web page** for an ordinary site. A quick local test is `http://localhost:8083/#start` with Rally running. Replace local destinations before publishing.

Unzip it and run `node serve.mjs` with Node 24. Open [localhost:8090](http://localhost:8090/) directly or paste its URL into [Door](http://localhost:8080/). The [included guide](../market/site/README.md) explains static hosting. Keep the hidden `.well-known` directory. Each export is a snapshot. Export again after publishing changes, or use the game kit if you want updates on startup.

## Work with a coding agent

Use Node 24 in the checkout. The command needs no package install. Keep the owner directory outside the game and outside the agent's checkout. An operator of a [hosted Workshop](HOSTING.md) can issue a link that lets a friend start their own project.

```sh
node examples/tools/workshop.mjs create ../my-market
node examples/tools/workshop.mjs invite ../my-market layout
```

The command prints a public project URL and a path to a private invite file. Give the agent the public URL and put only the invite link in its `DOOR_INVITE` environment variable. Use `texture:sign` for the sign alone or `district` for both. Load secrets from a private file or secret manager. Keep them out of prompts, screenshots and shell history.

```sh
node examples/tools/workshop.mjs pull "$PROJECT_URL" ../draft
# Edit ../draft/layout.json and permitted slots in ../draft/assets.json.
node examples/tools/check-plot.mjs ../draft/kit.json ../draft/layout.json
node examples/tools/workshop.mjs propose ../draft "Move the tea shop across from the arcade"
```

For a first task, try this prompt.

> Read the kit and layout in the draft folder. Move the tea shop to face the arcade. Keep the entrance, exit and reserved cells clear. Run the plot checker. Show the changed tiles and cost. Submit one proposal with the invite in your environment. Leave the live version alone.

The owner can open the private key file `.door-owner.json` from **My projects → Open with an owner key**, or review from the CLI. Replace the uppercase variables below with the ID and revision you actually reviewed.

```sh
node examples/tools/workshop.mjs review ../my-market
node examples/tools/workshop.mjs review ../my-market "$CHANGE_ID"
node examples/tools/workshop.mjs publish ../my-market "$CHANGE_ID" "$BASE"
node examples/tools/check-workshop.mjs "$PROJECT_URL" ../my-market/kit.json --media
```

Use `node examples/tools/workshop.mjs restore ../my-market "$OLDER" "$CURRENT"` to publish a copy of an earlier release. Use a new pull directory before the next proposal. Export `/source` or `District.json` and import it on another provider to move one version. A full service backup preserves private history too.

For an older proposal, run `node examples/tools/workshop.mjs merge ../my-market "$CHANGE_ID"` and review the returned layout and pixels. If approved, use its `base` as the version and append its `merge` value to the publish command.

## Take your history with you

Choose **History → Download history**. Keep the file as a project backup or add it to your own Git repository. Each release is one line of text. It includes published layouts and artwork, even versions you've replaced. Private review notes, drafts and keys stay with the original Workshop.

On a second Workshop, choose **My projects → Import history**. Check the project name, version count and permission to republish old art. **Publish a copy** creates a separate project and makes every imported version public. Back up the new owner key. Switch your game's project URL when you're ready. The old site still works independently.

The same steps work from a checkout. Choose fresh paths and keep owner directories out of Git.

```sh
node examples/tools/workshop.mjs archive ../my-market ../market.ndjson
node examples/tools/workshop.mjs import ../second-market ../market.ndjson
```

The CLI reads the source address from the owner file. Import targets the local demo by default. For an operator import, set `WORKSHOP_ORIGIN` and `WORKSHOP_ADMIN_KEY` for the destination. For a one-project invite, open the link in the browser and import there. The [file format](PROTOCOL.md#move-a-published-history) lets another provider read these files too.

## What the service owns

Workshop stores versions of one district, proposed edits and small textures. It renders a poster and an optional four-second, silent route preview from approved data. It never boots a submitted game or accepts remote scripts. A private directory or S3-compatible bucket caches the rendered files. The [player service](../player-service/) is separate. No player account, payment, registry entry or blockchain is needed here.

This is an invite-only reference service for trusted creators. Use your own review and rights process for artwork. An open public upload service would also need abuse reporting, moderation, rights disputes, account recovery and operational controls. See [the roadmap](../../ROADMAP.md).
