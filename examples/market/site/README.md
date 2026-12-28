# Play your district

This folder contains a game with your approved district and a guest Door viewer. It needs no account or connection to Workshop. An outbound door connects only to the destination you chose. Browsers require HTTP for the game modules.

Night Market uses its own shops and trees. Other kits appear as a walkable city model with the same footprints, turns and route. Each tile spans two meters in this game. Workshop’s separate game kit uses your project’s actual scale and lets you supply models and collision.

## Play on this computer

With Node 24 installed, open a terminal in this folder and run

```sh
node serve.mjs
```

Visit http://localhost:8090/ in a WebGL 2 browser. Use WASD to walk, drag to look and press T to turn. Collect three gems and press E for the festival. A configured live doorway lets you walk into a second game. A web link asks for a click. With no outbound URL, both doors can receive players.

## Host it anywhere

1. Copy `index.html`, `assets/`, `play/`, `game.json`, `client.json`, `preview/`, `licenses.txt` and the hidden `.well-known/` directory to an HTTPS static host. Use a different origin for each independently trusted game. Give the directory URL a trailing slash.
2. Serve `.well-known/door.json` and the preview files with `Access-Control-Allow-Origin: *`. The included `_headers` works with hosts that support that format. Allow your chosen viewer to embed `play/`. Keep the top-level guest viewer outside frames.
3. Open your published game URL directly. Then paste that same address into a separate Door browser and test the return trip. The arrival door is `#station`. A public game cannot link to a localhost destination.
4. Edit the far door's `href` in `.well-known/door.json` to choose another destination. Set `mode` to `link` for an ordinary page or omit it for a Doorway v2 game. Use only public addresses without secrets.

The snapshot lives in `game.json`. Export a new copy to update it. The host serves static files and never receives a publishing key. Confirm you have the necessary rights before sharing your build. See the [project roadmap](https://github.com/mwufi/openworld/blob/main/ROADMAP.md#help-shape-it) for licensing status.
