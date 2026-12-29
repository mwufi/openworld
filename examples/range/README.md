# Cork Range

A small first-person shooting gallery in Canvas 2D. It depends on the [mouse and shooter controls proposal](../../docs/proposals/controls.md), which isn't part of Doorway v2 yet.

From the repository root, run `npm run example:range`, then paste `http://localhost:8089/` into a Door viewer that implements the proposal. Set `RANGE_PORT` to use another port. The gate behind you leads to Neon Rally, or to `RALLY_PORT` if you set it.

| Control | Effect |
| --- | --- |
| Left button | Fire. Hold the button to keep firing. |
| Right button | Aim, which tightens the spread |
| **R** | Reload 12 corks |
| **Q** | Switch between turning with the mouse and pointing at targets with the cursor |

While you point with the cursor, the gun reloads itself. It also does so in a viewer without the proposal, where you drag to look and fire with **E**.

- `play/rules.js` has the targets, hit test and magazine. It doesn't use the DOM, and [range.test.js](../tests/range.test.js) covers it.
- `play/draw.js` paints the gallery and the score.
- `play/main.js` asks for controls, moves the player and connects the two.
