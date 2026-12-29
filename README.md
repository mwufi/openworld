# Door

**Walk from one web game into another.** Door is an open protocol that connects independently hosted games. You see the next game live through a doorway, walk through it and keep playing, even when the two games use different engines and have never heard of each other.

![Walking from a Godot garden into a Three.js village, then into a Canvas 2D race](.github/media/crossing.gif)

**[Play it in your browser](https://door-viewer.go-tools.workers.dev/)** · [Protocol](PROTOCOL.md) · [Make a game walkable](#make-your-game-walkable) · [Examples](examples/) · [SDK](sdk/) · [Contributing](CONTRIBUTING.md)

## How it works

1. Each game stays on its own site and publishes a small `door.json` file that lists its entrances.
2. A viewer loads both games in the player's browser and tells each one where to put its camera, so the two views line up at the doorway.
3. When the player walks through, the viewer hands the controls to the next game. It remembers the way back.

Everything runs on the player's device. There is no central registry and no server between the games, and players don't need an account. Each game keeps its own code, rules and physics.

The full specification is in [PROTOCOL.md](PROTOCOL.md).

## Try it

**In your browser.** Open the [public viewer](https://door-viewer.go-tools.workers.dev/) and hold **W** to walk from a Godot garden through a Three.js village and into a Canvas 2D race. You play as a guest and nothing needs installing.

To walk into your own game there, host it over HTTPS, press **L** in the viewer and paste its URL. You can also share a direct link: `https://door-viewer.go-tools.workers.dev/#visit=` followed by your game's URL-encoded address.

**On your computer.** You need Node 24, Python 3 and a browser with WebGL 2.

```sh
git clone https://github.com/mwufi/openworld.git
cd openworld
npm ci
npm run demo
```

Open [localhost:8082/#garden](http://localhost:8082/#garden) and hold **W** to walk through the arch from a Three.js village into a Canvas 2D race. Press **T** to turn around and walk back.

This runs two of the example games. To run all of them, including the Godot garden, use [Docker Compose](examples/README.md#run-everything).

## Make your game walkable

**Start from a working game.** This creates a small standalone project with no dependencies.

```sh
npm run create:world -- ../pier
node ../pier/serve.mjs
```

Open [localhost:8086](http://localhost:8086/) to play it. While the demo is running, choose **Open in Door** to walk from it into the race.

**Or connect a game you already have.** [Add Door to your game](docs/add-door.md) is one page with nothing to install: a JSON file and about 50 lines to paste. You can hand it straight to a coding agent. The steps below use the SDK instead.

Your game needs to run in a browser. Unity, Unreal and other native games need a web build to be walkable, but they can still link out to other games.

1. Serve `.well-known/door.json` next to your game, with CORS open to any origin.

   ```json
   {
     "protocol": "doorway/2",
     "name": "Pier",
     "runtime": "./play/",
     "start": { "z": 4 },
     "doors": [
       { "id": "pier" },
       { "id": "race", "z": 8, "yaw": 3.141592654, "href": "https://race.example/#start" }
     ]
   }
   ```

2. Connect your camera and input loop with the [SDK](sdk/).

   ```js
   import { createDoor } from '@mwufi/door'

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
   ```

   Keep your existing loop for players who open the game directly, when `window === window.parent`. `door.visible` stays false outside a viewer.

3. Check it. This walks into your local game and back in a real browser.

   ```sh
   npm run check:world -- http://localhost:8086/#pier --play
   ```

The SDK isn't on npm yet. Run `npm run pack:sdk` and install the resulting `dist/door.tgz` in your game, or copy the files from [sdk/](sdk/).

Working with a coding agent? Point it at [docs/add-door.md](docs/add-door.md) to add Door to a game, or [docs/llms.txt](docs/llms.txt) for everything else.

## What's in this repo

| Path | What it is |
| --- | --- |
| [PROTOCOL.md](PROTOCOL.md) | The specification |
| [sdk/](sdk/) | JavaScript and TypeScript adapter for games |
| [browser/](browser/) | The reference viewer, a static web page |
| [tools/](tools/) | Commands to create, check, record and build games |
| [tests/](tests/) | Tests for the protocol, SDK and viewer |
| [docs/](docs/) | Developer guide, design notes and research |
| [examples/](examples/) | Games and optional services built on the protocol. You don't need any of them to use Door. |

## Status

Door is early. The protocol, viewer and SDK work across the Godot, Three.js and Canvas 2D examples here. No game from another team has been connected yet, and that is the [next milestone](ROADMAP.md). If you try it, please [tell us what broke](https://github.com/mwufi/openworld/issues/new/choose).

Things to know before you build on it:

- The two games run on separate clocks, so a fast turn can show a frame of lag at the doorway.
- The viewer shows one level of doorway. You won't see a door through a door.
- Each game handles its own collision, multiplayer and anti-cheat. Treat scores and items from other games as claims by the player.

## License

[MIT](LICENSE). Bundled fonts and the Godot engine keep their own licenses, listed in [LICENSING.md](LICENSING.md).
