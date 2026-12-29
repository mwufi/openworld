# Cork Range

A small first-person shooting gallery in Canvas 2D. It shows how a game [asks for more controls](../../PROTOCOL.md#ask-for-more-controls).

From the repository root, run `npm run example:range`, then paste `http://localhost:8089/` into a Door viewer. Set `RANGE_PORT` to use another port. The gate behind you leads to Neon Rally, or to `RALLY_PORT` if you set it.

| Control | Effect |
| --- | --- |
| Left button | Fire. Hold the button to keep firing. |
| Right button | Aim, which tightens the spread |
| **R** | Reload 12 corks |
| **Q** | Switch between turning with the mouse and pointing at targets with the cursor |

While you point with the cursor, the gun reloads itself. It also does so in an older viewer, where you drag to look and fire with **E**.

- `play/rules.js` has the targets, hit test and magazine. It doesn't use the DOM, and [range.test.js](../tests/range.test.js) covers it.
- `play/draw.js` paints the gallery and the score.
- `play/main.js` asks for controls, moves the player and connects the two.
