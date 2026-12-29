# Door SDK

Connect a web game to [Door](https://github.com/mwufi/openworld), so players can walk into it from another game and back. The SDK works with any renderer and has no dependencies. It includes TypeScript types.

**Not on npm yet.** Until the first release, [install it from a file](#install-from-a-file). After that, run

```sh
npm install @mwufi/door
```

## Receive players

Publish a [`door.json` manifest](https://github.com/mwufi/openworld/blob/main/PROTOCOL.md#host-a-world), then connect your camera and input loop. Supply `movePlayer` and `drawWorld` from your game.

```js
import { createDoor } from '@mwufi/door'

if (window === window.parent) {
  startNormalGame() // Opened directly, outside Door.
} else {
  const door = createDoor()
  door.ready({ engine: 'My engine' })

  function tick() {
    requestAnimationFrame(tick)
    if (!door.visible) return
    const pose = { ...door.pose }
    if (door.active && !door.paused) movePlayer(pose, door.axes)
    drawWorld(pose)
    door.present(pose)
  }
  requestAnimationFrame(tick)
}
```

Call `createDoor()` in the browser before the page finishes loading. It needs `window`, so don't call it during server rendering. Your game still decides who can fly, what collides and where visitors may go.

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

const play = document.querySelector('#play')
const zone = linkZone(mesh, 'https://friend.example/', { reach: 2 })
const position = new Vector3()
play.href = zone.href
function update() {
  play.hidden = !zone.near(player.getWorldPosition(position))
}
```

Call `update()` in your render loop.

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

The package contains ES modules only. In a page without a bundler, copy the files or list each import in an [import map](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/script/type/importmap), for example `"@mwufi/door": "/node_modules/@mwufi/door/index.js"`.

## Install from a file

To install offline or try an unreleased change, run `npm run pack:sdk` in [the checkout](https://github.com/mwufi/openworld) with Node 24. Copy `dist/door.tgz` next to your game's `package.json` and run

```sh
npm install ./door.tgz
```

Imports stay the same. Keep the archive with your project and commit the lockfile.

[Doorway](https://github.com/mwufi/openworld/blob/main/PROTOCOL.md) · [Player services](https://github.com/mwufi/openworld/tree/main/examples/player-service) · [Workshop](https://github.com/mwufi/openworld/tree/main/examples/workshop) · [MIT](LICENSE)
