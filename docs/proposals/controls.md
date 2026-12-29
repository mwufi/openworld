# Proposal: mouse and shooter controls

**Status: proposed.** Nothing here is part of [Doorway v2](../../PROTOCOL.md) yet. The viewer and SDK on this branch implement it so you can try it. Run `npm run example:range` for a shooting range that uses it.

## The problem

A game behind a door receives movement, look direction, **E** (`action`) and **V** (`inspect`). The viewer keeps the keyboard and mouse to itself, and looking means dragging. That rules out three common kinds of game:

- **Shooters** need the mouse to turn the camera without dragging, a trigger that can be held, and a few more buttons.
- **Games you point at**, such as strategy, puzzle and building games, need to know where the cursor is.
- **Arrow-key games** such as 2048 need four separate presses. Today left and right only turn the camera.

Three of eight coding agents that each added Door to a small game ran into this, and so did trials with the Three.js shooter example and 2048.

## The idea

A game asks for what it needs by name. The viewer decides which physical input to use, draws the buttons on a phone, and reports named actions. The game never sees raw keystrokes, so a player's shortcuts, text fields and account stay with the viewer.

```js
const door = createDoor()
door.ready({
  controls: {
    pointer: 'lock',
    actions: [
      { id: 'fire', label: 'Fire', bind: 'primary' },
      { id: 'aim', label: 'Aim', bind: 'secondary' },
      { id: 'reload', label: 'Reload', bind: 'KeyR' },
    ],
  },
})

// In the game loop
if (door.held('fire')) shoot()
if (door.pressed('reload')) reload()
```

### `pointer`

| Value | Mouse | Touch |
| --- | --- | --- |
| `drag` | Drag to look, as today. The default. | Drag to look. |
| `lock` | Click once to capture the mouse, then move to look. **Esc** lets go. | Drag to look. |
| `cursor` | The cursor stays visible and its position goes to the game. Drag with the right button to look, unless the game binds `secondary`. | One finger points. A second finger drags to look. |

The click that captures the mouse isn't reported as an action. Opening a viewer panel, switching windows or entering a game that doesn't use `lock` releases the mouse.

### `actions`

Up to eight, each with a unique `id` (the same pattern as a door ID), a `label` of up to 18 characters and one `bind`:

- `primary` or `secondary` mouse button
- `KeyC`, `KeyE`, `KeyF`, `KeyG`, `KeyQ`, `KeyR`, `KeyX`, `KeyZ`
- `Digit1` to `Digit9`
- `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight` and `Space`

**F** and **R** are viewer shortcuts for full screen and restart. A game that binds one takes it over during its visit, and the viewer's own buttons still work. A bound arrow or **Space** no longer moves or turns the player, which is what a puzzle game like 2048 needs. All other viewer shortcuts stay reserved. The viewer shows every action as a labelled button, which is how touch players use them. In `cursor` mode a touch on the world is also `primary`.

Once a viewer grants any action, the single **E** action turns off, so `action` in `ready` becomes the fallback for older viewers. Bind `KeyE` to keep it.

A viewer skips an action it can't support and keeps the rest. An unknown `pointer` value becomes `drag`.

## Messages

There are no new messages, only optional fields. A game that doesn't ask never sees them.

| Direction | Message | Addition |
| --- | --- | --- |
| Game → browser | `ready` | `controls: { pointer, actions }`, what the game wants |
| Game → browser | `frame` | `controls` again to replace the request, for example to open a map that needs a cursor. It lasts until the visit ends. Repeating the same request does nothing. |
| Browser → game | `input` | `controls: { pointer, actions: ['fire', 'aim'] }`, what this viewer granted |
| | | `held: ['fire']`, the IDs down now |
| | | `presses: { fire: 12, aim: 3 }`, how often each was pressed this visit |
| | | `pointer: { x, y, locked }` or `null` |

A game notices a press when a count is higher than the last one it saw. Counts start again from 0 with every `activate`, which always begins a new visit. Presses while `paused` don't count. Counts can't be lost when two messages arrive before one frame, or when a click is shorter than a frame.

`x` and `y` run from 0 to 1 from the top left, like `bounds`. In `lock` mode they are always 0.5, and `locked` says whether the mouse is captured. `pointer` is `null` in `drag` mode or when the cursor is elsewhere. Previews never receive any of this.

Held actions end when the player crosses a door, opens a panel or leaves the window, and when the game changes its request. Holding the trigger while walking through a door never fires in the next game.

## SDK

| SDK | Meaning |
| --- | --- |
| `door.controls` | What the viewer granted. `null` until the first input, and always in an older viewer |
| `door.held(id)` | The action is down |
| `door.pressed(id)` | True once for each press, then cleared, like `action` |
| `door.pointer` | `{ x, y, locked }` or `null` |
| `door.setControls(controls)` | Replace the request until the visit ends |
| `aim(pose, aspect, x, y)` in `geometry.js` | The world direction under a screen point |

## Compatibility

| | Viewer without this proposal | Viewer with it |
| --- | --- | --- |
| **Existing game** | Unchanged | Unchanged. Same messages, same drag to look, same shortcuts. |
| **Game using controls** | Loads and plays. `door.controls` is `null`, so fall back to `door.action`. | Full controls |

The version stays `doorway/2` because neither side has to understand the new fields.

A second implementation can check four things: an existing game receives no new `input` fields, a click shorter than a frame raises its count by one, a held action isn't reported after a crossing, and a preview receives no controls.

## A related fix

The viewer dropped a movement key that was pressed and released between two frames. It now counts for one frame. This needs no protocol change.

## Left out for now

- **Letting a game turn the camera.** The viewer owns look direction and field of view because the view through a door has to match. A chase camera that follows a car, real recoil and a scope all need a way for the game to ask for a change. This is the most useful next step. A game can draw a kick on its weapon today.
- **Mouse wheel, gamepads and text entry.** Named actions leave room for wheel and gamepad bindings later.
- **Remapping and sensitivity.** These belong in the viewer, so a player sets them once for every game.
