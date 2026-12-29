# Connect your game to Doorway v1

The Three.js coast loads your game in a full-window iframe and clips the view to the arch. Your game renders its own scene and controls movement inside. A URL works once the page speaks `doorway/1`.

## Host the page

Serve the HTML and assets on a separate HTTPS origin. For local testing, HTTP works on `localhost`, `127.0.0.1` or `[::1]` with a different port. Use the final URL without credentials or redirects to another origin. Press **L** on the coast and paste it into **World URL**, or append `?door=https%3A%2F%2Fgame.example%2F` to the coast URL.

Static hosting works. Allow the coast in your CSP `frame-ancestors` policy and avoid `X-Frame-Options` settings that block embedding. Serve WebAssembly as `application/wasm`. The iframe gets `allow-scripts allow-same-origin`. Keep controls on the coast while embedded since pointer events go there.

## Connect and render

Copy [doorway.js](../examples/garden/web/doorway.js) into your game and load it as a classic script. Call `joinDoorway()` before the page finishes loading. Supply your own `resetWorld`, `step` and `render` functions.

```js
const game = joinDoorway()
const info = { name: 'Night Market', engine: 'WebGL', action: 'Ring bell', flight: false }

function draw(dt) {
  if (game.reset) resetWorld()
  if (game.inside) step(game, dt) // Update game.pose and game.star
  game.action = game.reset = false
  render(game.pose)
  game.present(info, game.pose, game.star)
}
```

Call `draw` every frame, even during previews. Use your own clock. Read `game.axes.forward`, `side` and `lift` in the range −1 to 1. Positive means forward, right and up. **E** sets `game.action` once. **V** toggles `game.inspect`. Set `flight` to true for touch flight controls. For standalone play, add local input when `!game.embedded`. See [the Godot bridge](../examples/garden/web/game.js) and [its movement code](../examples/garden/godot/main.gd).

## Align the arch

Each pose contains `{x, y, z, yaw, pitch, fov}`. Put the origin at the threshold’s floor center. X points right, Y up and negative Z into your game. At zero rotation the camera faces negative Z. Apply yaw about Y then pitch about local X in radians. Match the iframe aspect ratio and vertical field of view in degrees. If your game uses centimeters and the door is at `(500, 0, 0)`, map `x` to `500 + 100 * x` and invert with `(worldX - 500) / 100`. Convert all axes back before reporting the pose.

The opening is 3.6 units wide with a semicircle of radius 1.8 above straight sides 3.1 high. Keep `z < 0` inside until the player can walk out. **Before calling `present`**, check `abs(x) <= 1.6` and `abs(y - 1.6) <= 0.1`. On crossing, set `y = 1.6` and `z = 0`. The adapter sends an exit automatically at nonnegative Z. The coast rejects exits past `z = 0.5` or outside those bounds.

## Implement the messages directly

On iframe load the parent sends `{type: 'connect', protocol: 'doorway/1'}` by window message. Verify the parent window, allowed origin and protocol. Use `event.ports[0]` for everything else. Send `ready` once with `protocol: 'doorway/1'`, `name`, `engine`, `action` (strings up to 36 characters each) and optional `flight`. Send `{type: 'error'}` on startup failure.

| Parent message type | Guest response |
| --- | --- |
| `preview` | Render the supplied `pose` and `star` without moving. Reply with `frame` and `inside: false` to open the arch. |
| `enter` | Start a new visit at the supplied `pose` with the supplied `star`. Report `inside: true`. |
| `input` | Apply `forward`, `side`, `lift`, `yaw`, `pitch`, `fov`, `action` and `inspect` for the current visit. |
| `reset` | Clear local progress and return to preview. |

The parent advances the integer `visit` on entry, accepted exit and restart. Echo it unchanged. Ignore older visits and accept input only while inside the matching visit. Send `{type: 'frame', visit, inside, pose, star}` with optional `stats` text. To leave, send one `exit` with the same fields and **still set `inside: true`**. Wait for the next preview. Set `star` to true on pickup. The coast keeps it until restart or reconnect.

Send `ready` within 55 seconds and keep sending frames within 16 seconds of each other. Use finite pose values, a position less than 10,000 units from the origin, pitch within ±π/2 and FOV from 20 to 135 degrees. The views share no depth buffer, physics or arbitrary inventory. Keep the sightline through the opening clear.
