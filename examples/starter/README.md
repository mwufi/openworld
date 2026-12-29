# Your first Door game

In this generated folder, run `node serve.mjs` with Node 24 and visit [localhost:8086](http://localhost:8086/). Hold **W** to walk. Press **T** to turn around. No npm install is needed.

To cross a door, start the [reference browser and games](https://github.com/mwufi/openworld/blob/main/examples/README.md#run-everything) and click **Open in Door**. Hold **W** to walk into the pink arch. In the other game release **W**, press **T** and walk back.

Try [the pier entrance](http://localhost:8086/#pier) and [the exit](http://localhost:8086/#exit). You’ll start at opposite ends of the room. **Open in Door** keeps the entrance and leaves out query parameters and unknown fragments.

- `.well-known/door.json` names the game and connects its exit. The green arch receives travelers at Z = 0. The pink arch leads out at Z = 8.
- `play/main.js` connects the same game to local controls or the Door browser.
- `play/draw.js` draws the room. Replace this and `movePlayer` with your engine’s camera and movement.
- `sdk/door.js` and `sdk/geometry.js` handle the protocol. Keep them together.

If you selected preview files in the guide, include the `preview/` folder when publishing. You can also [record the game](https://github.com/mwufi/openworld/blob/main/PROTOCOL.md#record-a-preview) from a Door checkout and include the resulting `clip/` folder. Serve preview media with anonymous CORS.

On your own domain, **Open in Door** uses the [public viewer](https://door-viewer.go-tools.workers.dev/). To use another viewer, change its URL in `play/main.js`. Replace any local game URL in `.well-known/door.json`. Publish `index.html`, `play/`, `sdk/` and the hidden `.well-known/` folder. Serve the manifest with anonymous CORS and allow the intended viewer to frame the runtime. In an Open World checkout, run `npm run check:world -- https://your-domain.example/#pier`, then open the printed URL to test an actual crossing.

Keep `Door-LICENSE.txt` with the published game. Door’s SDK and starter code use MIT. Your own game, uploads and previews keep their own terms.

[Protocol](https://github.com/mwufi/openworld/blob/main/PROTOCOL.md) · [Licensing](https://github.com/mwufi/openworld/blob/main/LICENSING.md)
