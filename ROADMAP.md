# Door community roadmap

**What would make a game worth linking to?** Imagine a friend invites you to their harbor. You arrive together, sail to a door someone else built, and step into a race. The two games have different owners and rules. You choose what to bring.

Door is a web protocol and a first implementation of that idea. This roadmap is a proposal for discussion. The milestones below describe things a player or developer should be able to demonstrate. There are no promised dates.

[Run the demo](README.md#run-door-with-orbstack) · [Implement a door](PROTOCOL.md) · [Read the player API](api/README.md) · [Open a discussion in Issues](https://github.com/mwufi/openworld/issues/new)

## Playable today

- **Cross engines.** Walk from Sky Garden in Godot through Azure Coast in Three.js to Neon Rally in Canvas 2D. Each runs locally on its own origin. The browser aligns views, passes control and remembers a return route.
- **Bring a keepsake.** Find a star in the garden. Give Rally permission to see your collection and it appears on the car. The garden's flight controls stay behind.
- **Play as a guest.** Local travel and saves work with the identity service offline. The optional provider supports passkeys, Ethereum wallets, per-game player IDs, cloud saves, keepsakes and scores.
- **Meet friends.** Join a private party by link or code. See position markers and visit a friend's game. Each game still runs its own simulation.
- **Add another game.** The [test track](examples/hello/) runs on a separate server. Link to an ordinary site with confirmation or walk into Rally and back without editing Rally.
- **Build a district.** In [Workshop](workshop/), invite a friend to edit a market or a single sign. Review the changes, publish and play them in Three.js. Share an offline editor or use a self-hosted provider. Take a version with you in a game kit.
- **Check the device first.** Games can declare rendering requirements. An unsupported device can show a poster, play a short preview and offer another game without loading the engine.

The reference games and test track are maintained in this repo. Independent adoption is the next test.

## Next milestone · A world from another team

A creator should be able to publish a compatible game on their own domain by following the public guide. A player pastes its URL into an unmodified Door browser, enters, comes back and can share the entrance with someone else.

| Work to try | How we'll know it works |
| --- | --- |
| Test an independent implementation | A second team shares a playable URL and a list of assumptions it had to make. No registry entry or change to this client is necessary. |
| Check compatibility | Try the [local round-trip check](PROTOCOL.md#test-a-local-game) on an independently built engine. Report where it disagrees with real movement, collision or the visible camera. |
| Make failures safe | Try a slow, offline or unfriendly destination. The current game must remain playable. No permission is granted by opening a preview. |
| Measure the cost | Publish test scenes, device details and frame times for a phone and a laptop. Compare a single game with an approaching doorway. |

## Take a district to another game

Try the [published layout](workshop/PROTOCOL.md) in a game outside this repo. Verify that collision, scale and entrances agree in a second engine. Try our Unreal export in a real project and publish a tiny importer with fixtures. Build a second provider that passes the [public checker](tools/check-workshop.mjs).

Before open uploads, design a way to credit authors, record usage rights, report unsafe artwork and remove a specific asset across pinned releases. Today a trusted owner reviews edits and an operator can remove an entire project. A successful layout check says nothing about content rights.

The [design notes](docs/platform.md) explain what we can learn from Roblox and which decisions stay with the game.

## Then · Join a friend across worlds

A guest follows an invitation, chooses a party name, sees where they'll land and joins at a checkpoint the destination considers safe. The two players can cross again together or split up.

- Let each game choose a meeting point, session capacity and what happens when a session is full.
- Offer a choice before following a party into another site. Make leaving, blocking and reporting easy.
- Try two independent implementations of the same presence messages. Keep authoritative multiplayer, inventory and matchmaking with the game.

## Later · More than one browser and provider

- **Discovery.** Try a curated route, bookmarks and links from friends. Compare how often people find a second game they want to revisit. Treat public directories as optional.
- **Portability.** Test a second client and a second account provider. Define what can be exported, imported or revoked without joining identities across games. Today's provider picker doesn't migrate an account.
- **Trust.** Show who issued a keepsake and what the receiving game accepts. Test expired credentials, compromised issuers, impersonation and recovery before considering anything with monetary value.
- **Stewardship.** Agree on version changes and how independent implementations can challenge an ambiguous rule. Guest travel should continue to work without a particular company, chain or sign-in service.

## Help shape it

1. Pick a small behavior to test. Try [a fourth game](PROTOCOL.md#try-a-fourth-game) or [the doorway rendering checks](docs/rendering.md).
2. [Open an issue](https://github.com/mwufi/openworld/issues/new) with the game URL or a minimal example, engine and browser versions, expected behavior and what happened. Remove account tokens, private invites and personal data.
3. For a protocol change, include a wire example, what an older client will do, and a check that a second implementation can run.

**You can use the SDK and game starter code under MIT.** Keep the included notice. See [which files are covered](LICENSING.md) before reusing another part of Door. The rest of the repo has no general license yet.
