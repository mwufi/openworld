# A night market in a single-player game

This is a local experiment from the [Roblox study](../../docs/platform.md). One game owns a kit of pieces. A player or agent proposes a layout using only the IDs in that kit. The files work without a server, game account or shared renderer.

## Try a change

From the repository root, with Node 24, run

```sh
node tools/check-plot.mjs examples/market/kit.json examples/market/layout.json
```

The sample costs 18 of 25 points. The path runs from the station at (3, 5) to the door at (3, 0). Copy [layout.json](layout.json), move a tree and run the checker with the new file. A failed check writes a JSON error to stderr and exits with code 1. An input or file error exits with code 2. Each input file is capped at 256 KiB.

Try this task with a coding agent.

> Read kit.json. Rearrange the stalls into a courtyard around a tree. Use only the listed pieces, keep the route open and stay within budget. Write a new layout file, check it and show the diff. Leave the kit and the original layout alone.

## Add it to Three.js

Copy [plot.js](../../sdk/plot.js) and [three.js](../../sdk/three.js) together. Load the kit from your own game and supply local models with their floor pivots centered. A model starts facing north, along negative Z.

```js
import { Group } from 'three'
import { plotGroup } from './sdk/three.js'

const district = plotGroup(Group, kit, layout, {
  noodles: () => ramenStand.clone(),
  tea: () => teaHouse.clone(),
  arcade: () => cabinet.clone(),
  tree: () => cherryTree.clone(),
  lantern: () => paperLamp.clone(),
})
marketAnchor.add(district)
```

The helper validates the entire proposal and returns a detached group. If it throws, leave the current district in place. Your game decides when to swap groups and how to handle navigation, collision and disposal of shared materials.

## Prepare rows for Unreal

```sh
node tools/check-plot.mjs examples/market/kit.json examples/market/layout.json --unreal > Market.json
```

Use the output only on success. Import the JSON as a Data Table. Use a row struct with `Piece` (Name), `X`, `Y`, `Z` and `Yaw` (numbers). `Name` is the row key. In Blueprint, iterate rows, look up `Piece` in your own map of allowed Actor classes and apply the row transform relative to the market anchor. Author the Actors facing positive X. Skip the whole update if any class is missing. This export prepares data only. Check the table and collision in your own project before shipping.

## What a layout means

- The game owns [kit.json](kit.json), including the plot, kit version, current revision, grid, reserved spaces, cost limit and allowed pieces. Increase the kit identifier if geometry or behavior changes incompatibly. A layout declares its exact kit, plot and base revision.
- Coordinates are integer cells measured from the northwest. X grows east and Z grows south. The anchor is the center of cell (0, 0). A placement starts at the northwest cell of its rotated footprint. Each `turn` rotates clockwise by 90 degrees from north. Turns 1 and 3 swap width and depth.
- The checker returns meters at the footprint center for Three.js. The Unreal export maps (x, z) to (−100z, 100x, 0) in centimeters and multiplies the turn by 90 for yaw.
- All pieces are solid rectangles. Reserved cells stay empty and walkable. The route assumes a one-cell player and no diagonal moves. The test says nothing about a character’s real capsule, height, navigation mesh, animation or frame rate. Test these in the actual game.
- Treat submissions as data. Never use a piece ID as a module name, remote URL or free-form class path. A successful check says the proposal fits the kit. It grants no right to publish. A hosting service would need to recheck the trusted kit and current revision, review the composition and preserve the last accepted layout.
