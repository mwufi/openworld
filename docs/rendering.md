# Looking through a Door

The browser projects the arch and sends the other game a camera pose. The two renderers never read each other’s pixels. That makes it possible to host each game independently, but it also means the browser can’t tell whether a tree in the first game should hide the second one.

Our three games opt into [transparent openings](../PROTOCOL.md#stop-scenery-showing-through-doors). The destination sits behind the current game. The game clears only the pixels of its own visible opening.

- Godot tests the opening against the garden’s depth buffer, so a branch or crystal can cover just part of the arch. A far sphere supplies the procedural sky on a transparent viewport.
- Three.js writes transparent pixels and depth to the same arch mesh in its shaded and blueprint scenes. The travel pass lives in a separate CSS3D layer. The preview clips at the entrance so the virtual camera can travel through the lighthouse without showing its walls.
- Neon Rally cuts an opening into the cached road before painting nearby scenery, gems, the car and the scoreboard.

## Check the view

Run `PREVIEWS=1 npm run test:occlusion` with all four sites up. The test restores fixed camera positions through browser history and reads the final Chromium screenshots. It checks the canopy and the path under it, a gem in front of the doorway, the distant arch, the paving at three close approach distances, the scoreboard, the pinball table, the travel pass and the blueprint. The images go to `previews/`. Reading pixels is confined to the test.

A second check drives back through the pit lane at 20 frames per second. In this case two late frames can put the coast 2.5 meters behind the car and show the sea under the path. Door estimates the next preview depth from the last movement and input still in flight. It caps the estimate at the threshold and uses the game’s actual pose for collisions and travel. Sudden speed changes and unequal frame rates can still cause small differences in timing.

## Check performance

Run `npm run bench` with the same browser, machine and viewport across builds. The test walks from the garden to the coast so the cost of an idle Godot instance is included. It measures time between animation ticks in the client and separately counts frames that actually paint in each game. The on-screen **I** counter reports the client rate.

Opening a menu pauses input and tells both the game and its live preview to reuse their last image. They still report their poses. A resize, changed opening or return to the game triggers a repaint. The benchmark checks for zero game repaints behind an unchanged profile after a short settling period. In a 900 × 580 SwiftShader test, the client went from 8.1 to 60 fps with the Sky Garden profile open, and from 19.4 to 60 fps in Neon Rally.

```sh
npm run bench
VIEWPORT=1440x900 DPR=2 npm run bench
```

One headless Chromium 156 run with SwiftShader on the same Linux machine gave the following client frames per second. These are observations from software rendering. Physical GPUs, refresh rates, thermal limits and other tabs all affect the result.

| View | Build | At the gate | Walking into Rally | Driving |
| --- | --- | ---: | ---: | ---: |
| 900 × 580, 1× | [Before](https://github.com/mwufi/openworld/commit/4f9c062) | 2.7 | 2.6 | 3.0 |
| 900 × 580, 1× | [With culling and depth](https://github.com/mwufi/openworld/commit/2497411) | 60.0 | 34.2 | 59.5 |
| 1440 × 900, 2× | Before | 1.3 | 1.4 | 2.0 |
| 1440 × 900, 2× | With culling and depth | 56.8 | 16.3 | 56.3 |

At 900 × 580 the coast repainted 24.8 times per second during the walk and Rally repainted 34.2 times per second. At 1440 × 900 the rates were 11.7 and 16.0. The coast stops drawing when the arch fills the screen. Both hidden WebGL games issued zero draw calls during the driving sample. The benchmark asserts that condition.

The main savings come from suspending invisible worlds, excluding geometry outside the camera or behind a portal, caching the road and animating just the gems when the view settles. The web adapters can lower internal resolution during slow movement and restore detail when the camera stops. The motion cost of two live scenes remains most noticeable on a high-resolution display.
