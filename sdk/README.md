# Door SDK

Give a player a link to another game, connect a game to a Door browser or load a district a friend designed. You can do each separately. The JavaScript modules include TypeScript declarations. There’s no required renderer, account or provider.

## Install from a file

Use a copy of `door.tgz` from your own build or a host you trust. Save it next to your game's `package.json` and run this command.

```sh
npm install ./door.tgz
```

Keep the archive with your project and commit the lockfile. The package name `@mwufi/door` below resolves to that local archive. Door doesn’t publish it to a public registry. To build your own copy, run `npm run pack:sdk` in [the checkout](https://github.com/mwufi/openworld) with Node 24 and copy `dist/door.tgz`. Packaging works offline without installing the full demo.

## Link two games

Use a normal link for any web game. A game that speaks Doorway can also open at a specific entrance in a viewer you choose.

```js
import { doorURL } from '@mwufi/door'

const play = document.querySelector('#play')
play.href = doorURL('https://friend.example/')

// Supply a viewer origin to enter a compatible world.
const enter = document.querySelector('#enter')
enter.href = doorURL('https://friend.example/#pier', 'https://viewer.example')
```

For a Three.js game, reuse your own `three` installation. TypeScript projects should also have matching `@types/three` declarations. The example below uses an existing door mesh, a player and a link on the page. Let the player choose when to follow it.

```js
import { Vector3 } from 'three'
import { linkZone } from '@mwufi/door/three'

const zone = linkZone(mesh, 'https://friend.example/', { reach: 2 })
const position = new Vector3()
play.href = zone.href
function update() {
  play.hidden = !zone.near(player.getWorldPosition(position))
}
```

Call `update()` in your render loop. To walk through without leaving the current viewer, host a [Doorway manifest and game frame](https://github.com/mwufi/openworld/blob/main/PROTOCOL.md) and use `import { createDoor } from '@mwufi/door'`. The SDK supplies input and camera state. Your game still decides who can fly, what collides and where visitors may go.

## Load a shared district

Keep a trusted kit and a working fallback layout in the game. Your game supplies the models, lights, ground and collision. Point `project` at a public Workshop project or a pinned release. No publishing key belongs in a game.

```js
import { Group } from 'three'
import { loadDistrict } from '@mwufi/door'
import { plotGroup } from '@mwufi/door/three'

async function buildBlock(project, kit, fallback, factories) {
  const scene = await loadDistrict(project, kit).catch(() => ({ kit, layout: fallback }))
  return plotGroup(Group, scene.kit, scene.layout, factories)
}
```

Each factory returns a fresh model facing negative Z, with its pivot at floor level. `plotGroup` checks both the online and fallback layouts. For a ready-made scene, Workshop’s **Download game kit** includes models, the loader, an offline copy and an Unreal Data Table.

## Pick a module

| Import | Use |
| --- | --- |
| `@mwufi/door` | Links, Doorway adapter, geometry helpers, standalone sign-in, layout checks and public Workshop reads |
| `@mwufi/door/three` | Interaction zones and placement of local Three.js models |
| `@mwufi/door/arch` | A depth-tested cutout for a live portal |
| `@mwufi/door/geometry` | Camera transforms and entrance placement |

[Doorway](https://github.com/mwufi/openworld/blob/main/PROTOCOL.md) · [Player services](https://github.com/mwufi/openworld/tree/main/examples/player-service) · [Workshop](https://github.com/mwufi/openworld/tree/main/examples/workshop) · [MIT](LICENSE)
