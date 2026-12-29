# 2048, with a door

[2048](https://github.com/gabrielecirulli/2048) has no 3D world, no camera and no player. Here you can still walk into it from another game: the real, running page hangs on the wall of a small room. None of 2048's own files changed. This folder leaves out the ones the game doesn't load, such as its Sass sources and phone icons.

## What was added

| File | What it is |
| --- | --- |
| `.well-known/door.json` | Says where the doorway is, and that visitors load `play/` |
| `play/index.html` | The room. About half is pasted from [Add Door to your game](../../docs/add-door.md): `connectDoor`, `openDoorView`, `put` and `drawCamera`. |

The room loads `index.html` in an iframe and knows only its keys and three buttons. All the rules, scores and animations are 2048's own.

## Playing

- Walk with **W A S D** and drag to look.
- **V** puts your hands on the board, and its frame turns yellow. Now **W A S D** slide the tiles. **V** again lets you walk.
- **E** presses the button in the middle of your view: New Game, Try again or Keep going.

On a phone, use the stick and the on-screen buttons. Arrow keys don't slide tiles here, because Door uses left and right to turn. Many browsers also keep a separate best score for visits through Door.

## Run it

Save `serve.mjs` from [step 5 of the guide](../../docs/add-door.md#5-check-it) next to your Door checkout, then run this from the checkout.

```sh
node ../serve.mjs examples/2048 8086
```

Open `http://localhost:8086/` for the ordinary game. To walk in and out automatically, run this in a second terminal:

```sh
npm run check:world -- http://localhost:8086/#entrance --play
```

## Do the same with your game

This works for most games that run in a page and use the keyboard. Change the size of the iframe, the four key codes in `slide` and the buttons in `buttonAt`. The iframe must be on the same origin.

## Credit and license

2048 is by [Gabriele Cirulli](http://gabrielecirulli.com), under the [MIT license](LICENSE.txt). Its Clear Sans font is copyright 2012 Intel Corporation, under the [Apache License 2.0](style/fonts/LICENSE.txt). The room and Door are MIT licensed.
