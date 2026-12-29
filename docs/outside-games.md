# What Door cost four existing games

We added Door to four open-source games that other people wrote, to see what it takes. Coding agents did the work, twice for each game: first with the [SDK](../sdk/), then by pasting the code from [Add Door to your game](add-door.md). All four passed the walk-in, walk-out check both ways and still work on their own pages.

## With nothing to install

| Game | Built with | Lines to write | Lines to paste | Dependencies | Existing lines edited or removed |
| --- | --- | --- | --- | --- | --- |
| [three.js shooter](https://github.com/mrdoob/three.js/blob/dev/examples/games_fps.html) | Three.js | 116 | 49 | 0 | 4 |
| [noa testbed](https://github.com/fenomas/noa-examples) | Babylon.js voxel engine | 113 | 49 | 0 | 0 |
| [2048](https://github.com/gabrielecirulli/2048) | Plain web page | 117 | 82 | 0 | 0 |
| [Racing game](https://github.com/pmndrs/racing-game) | React Three Fiber | 199 | 49 | 0 | 2 |

"Lines to write" counts everything we wrote for Door, including `door.json`, blank lines and comments. The racing game also had to host its own copy of a decoder that it normally loads from a CDN.

Pasting beat the SDK. The SDK version took 133 to 259 lines of new code in the same games, against 91 to 175. Most of the difference came from the viewer now noticing when a player walks through a door.

## Where the lines go

- **Movement and collision** is the largest part, at 15 to 80 lines. The racing game is at the top because visitors arrive on foot and can get in the car.
- **Drawing the archway** takes 3 to 18.
- **The camera and units** take 5 to 25.
- **Stopping the game's own loop, menus and HUD** takes the rest. An engine that insists on owning its loop costs about 24 lines.

2048 is different, because it has no 3D world. Its lines build a small room with the real game on the wall. See [the example](../examples/2048/).

## What visitors lose

A game played through Door gets its input from the viewer, so some controls change.

| Game | Works | Doesn't work through Door |
| --- | --- | --- |
| Shooter | Walking, jumping, throwing with **E** | Mouse look without dragging, click to fire, holding to charge a throw |
| Voxel world | Walking, jumping, throwing a ball with **E** | Breaking and placing blocks, zoom |
| 2048 | The whole game, with **V** and **W A S D** | Arrow keys and swipes |
| Racing game | Walking, getting in and out, driving | Its own chase camera, minimap, leaderboard and horn |

Since these trials, games can [ask for more controls](add-door.md#ask-for-more-controls): mouse look, click and hold, a cursor, arrow keys and more buttons. We haven't gone back and added them to these four.

The other rough edges we found:

- The other game is painted over anything in front of the doorway unless you [cut a hole for it](add-door.md#let-your-objects-pass-in-front).
- Speed doesn't carry through a door, so a driver arrives standing still.

## What we didn't test

Everything ran in Chromium with software rendering and scripted input. Nobody has played these versions by hand, on a phone, in Firefox or Safari, or from a public host. The agents also knew each game from the first round when they did the second. Only 2048 is published in this repo.
