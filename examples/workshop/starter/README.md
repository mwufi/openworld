# Your district

Open `Preview.html` to turn the model around offline. You can send this whole folder to a teammate. It contains an approved public snapshot and no keys or pending changes.

## Add it to Three.js

Copy the `door` directory into your source tree. Use your game's existing installation of `three`. The preview uses Three.js r188. TypeScript declarations come with the kit. TypeScript users also need `@types/three` matching their engine. Add these lines in your scene setup.

```js
import { createDistrict } from './door/three.js'

const district = await createDistrict()
scene.add(district)
```

Add your own lighting and floor. The origin is the center of the northwest cell. Positive X goes east, negative Z faces north. Units are meters. Position the group like any other Three.js object. `district.userData` gives you the revision, source, placements in local meters and a route in grid cells. Your game decides collision, navigation and when to swap versions.

Night Market includes its own shops, trees and lamps. Other kits show blocks sized to the actual footprints. Pass `{ factories: { tree: () => myTree.clone(), … } }` to use your own models. Provide every piece in your kit, centered at floor level and facing negative Z. Look up IDs locally. Never turn a piece name into a script or URL.

By default the loader reads the latest approved release once on startup. It checks the layout against your bundled rules and falls back to the included snapshot if the service is unreachable or the layout fails. A missing online sign is skipped. Use `{ source: 'bundled' }` for zero requests or `{ source: 'pinned' }` to request this exact revision. Set `project` in `door/project.js` to your own public HTTPS project URL when you move hosts. A localhost URL only works on the same computer.

## Other engines

- In web code, `import { readDistrict } from './door/district.js'` and call `await readDistrict()`. It has no engine dependency. Local images are base64 RGBA, remote images provide an approved PNG URL.
- For Unreal, import `Unreal.json` into a Data Table with a Name field `Piece` and numeric fields `X`, `Y`, `Z` and `Yaw`. `Name` is the row key. Map each piece to an allowed Actor facing +X. Coordinates are centimeters and yaw is degrees. Test collision in your game.
- `District.json` is a source backup for Workshop. Import it to create a separate project. Its public version has no history, drafts, keys or account information.

## Link another game

In Three.js, `linkZone` accepts an existing Object3D and a public URL. Check `near` every frame with a world position. Always let the player choose to open an external site.

```js
import { linkZone } from './door/three.js'

const exit = linkZone(myArch, 'https://example.org/my-friends-game/')
enterButton.onclick = () => window.open(exit.href, '_blank', 'noopener,noreferrer')
// In your update loop
enterButton.hidden = !exit.near(playerWorldPosition)
```

For live camera handoff, see the [protocol](https://github.com/mwufi/openworld/blob/main/PROTOCOL.md). Keep `Door-LICENSE.txt` for the MIT-licensed SDK and starter code and `Three-LICENSE.txt` for Three.js. Check the [licensing notes](https://github.com/mwufi/openworld/blob/main/LICENSING.md) and get permission to distribute the project data and art separately.
