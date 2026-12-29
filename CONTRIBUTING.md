# Contributing to Door

**The most useful thing you can do is connect a game we didn't write.** Paste its URL into an unmodified viewer, walk in, walk back and [tell us](https://github.com/mwufi/openworld/issues/new/choose) the first thing that was confusing or broken.

Bug reports, protocol questions and pull requests are welcome too. The [roadmap](ROADMAP.md) lists what we'd like to try next.

## What should stay true

- **Players can start anywhere.** Any game URL works for a guest. Travel needs no account, wallet or central registry.
- **Each game sets its own rules.** Abilities don't carry over unless the receiving game accepts them. A preview never grants access to a player's account.
- **Developers can start small.** A link is enough to send players somewhere. Receiving them takes a manifest and a camera and input loop.
- **Services are optional.** Anything that needs a server belongs in [examples/](examples/), and the core has to work without it.

## Set up

Use Node 24.

```sh
npm ci
npm test
```

| Change | Also run |
| --- | --- |
| Protocol, viewer or SDK | `npm run test:world` walks into a separate game and back. For SDK types, run `npm run build:workshop && npm ci --prefix tests/sdk && npm run test:sdk`. |
| Preview recorder | `npm run test:record`, which needs FFmpeg with libx264 |
| Example games and services | The [checks for examples](examples/README.md#check-a-change) |

Browser tests need Chrome or Chromium. Set `CHROMIUM_PATH` if it isn't found.

## Propose a protocol change

Open an issue before writing much code. Include an example message or manifest, what an older viewer or game will do with it, and a check that a second implementation could run. Update [PROTOCOL.md](PROTOCOL.md), the [SDK](sdk/) and the [viewer](browser/) together.

## Release the SDK

Merging never publishes to npm. Maintainers follow [Releasing the SDK](docs/releasing-the-sdk.md).

## Report a bug

Include the game URL or a small example, your engine and browser versions, what you expected and what happened. Remove account tokens, private invites and personal data first.

By contributing, you agree that your work is released under the [MIT license](LICENSE).
