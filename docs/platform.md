# What Door can learn from Roblox

**Give a developer who shipped a game this morning two ways to let someone else add to it tonight.** They can put a door to another creator’s game on an arcade cabinet. Or they can mark out a block of their own city and let a player or coding agent design a night market there.

The distinction matters. The arcade can run entirely different code. The market uses pieces, physics and rules the city already has. Both can work in a single-player game with no shared simulation.

[Requirements and tests](platform/requirements.json) · [API inventory](platform/cloud.json) · [Community roadmap](../ROADMAP.md) · [Open the local explorer](http://localhost:8080/docs/platform/)

## The strongest evidence for a district service

Roblox already has an API to clone a whole place. Its [CreatePlaceAsync reference](https://github.com/Roblox/creator-docs/blob/c8bbcdb645a1c1530019f35c33c5dcc8d6668d81/content/en-us/reference/engine/classes/AssetService.yaml#L560-L577) warns developers how hard it is to keep scripts updated across many clones. For player-built worlds it recommends storing creations as data.

Imagine fixing the way customers line up at a noodle stall. With a separate copy of the game in every market, you have a thousand upgrades to manage. With a thousand layouts pointing to the same stall in your game, you fix the behavior once. You can still publish a new layout without rebuilding the game.

This suggests three different things Door could help creators publish.

| A player wants to… | What travels | Who decides what happens |
| --- | --- | --- |
| Put a design on a sign | A reviewed, versioned image with credit and usage permissions | The game decides which surfaces can display it. |
| Build a market around a station | A layout naming a kit, plot, base revision and placements | The game supplies the models and rules. The owner accepts or rejects changes. |
| Build a racing game inside the arcade | A URL with a public entrance and optional integration features | The destination runs its own code and decides who can enter. |

These choices give Door a useful place in a one-day project. Start with the smallest thing the creator wants to delegate. A player who can design a sign gets no permission to edit a quest, publish a release or redirect an exit.

## What a developer would add

**What shipped after this study.** [Workshop](../examples/workshop/) now lets a creator try this loop with one real game. A friend can edit a layout or a named sign. The owner compares a proposal, publishes a numbered version and can roll back. A Three.js kit includes an offline copy. Unreal gets Data Table rows. The requirements explorer preserves the original baseline so readers can see why these choices came first.

**Today**, an ordinary trigger can open a public game URL. A compatible web game can [expose a live entrance](../PROTOCOL.md#connect-an-engine) by implementing Door’s camera and input handoff. [Optional player services](../examples/player-service/README.md) already include scoped game identities, cloud saves, keepsakes, casual scores and party presence. A party marker doesn’t put two avatars in one simulation.

**For the first district trial**, give the game one small, versioned file describing where players can build, a catalog of pieces and a validation budget. Give the builder a local draft. The only game-specific work should be mapping piece IDs to objects and choosing where and when to place them.

| | Three.js | Native Unreal |
| --- | --- | --- |
| An exit now | Use an ordinary link or an explicit action on a nearby mesh. | Connect an interaction to Launch URL. The system browser opens. |
| A district proposal | Validate JSON, then assemble a group from local constructors at the plot anchor. | Load the same placements and map identifiers to an allowlist of local Actors or Blueprints. |
| A live, aligned view | Supply a camera, frame and input adapter to the Door browser. | The current browser cannot embed a native executable. This would need a separate runtime integration. |

Roblox’s [Unreal comparison](https://create.roblox.com/docs/unreal) illustrates why sharing object classes would be brittle. An Actor and a Part have different physics defaults. Agree on a cell, heading and identifier. Let each game choose its implementation. A layout is portable between games that understand the same kit.

## What belongs in the open contract?

| Layer | Responsibility | What can be replaced |
| --- | --- | --- |
| Public protocol | Locate a game or plot, discover capabilities, name a compatible revision, request entry and explain refusal. Define the smallest exchange and fixtures. | Another client or server can pass the same tests. |
| Browser or launcher | Show the real destination, ask for consent, manage input, protect the return path and close broken previews. | A game can start with a URL and keep its own menus. |
| Game | Own rules, progression, physics, cameras, assets, collision, validation budgets and consequences. | A studio can keep its own servers, accounts and release process. |
| Optional provider | Store proposals, assets and saves. Issue limited permissions. Handle review history, distribution and removals. | Start with local files. A host could later offer managed storage or self-host the same interface. |
| Developer tools | Generate examples, validate drafts, stage a preview, run a playtest and explain failure. | Use an editor, a CLI or any coding agent that can consume the same contract. |

A useful independence test is whether a developer can stop our account service, open a game, render the last playable market and follow an ordinary exit. A stronger test is whether a second team can implement the same exchange using only the specification. Our examples share one repository, so that second test is still open.

## Decisions that are easy to miss

### The invitation is a request

Roblox separates [outbound permissions from inbound access](https://create.roblox.com/docs/projects/teleport#configure-secure-teleportation). Its [deep-link guide](https://create.roblox.com/docs/production/promotion/deeplinks) warns that launch data is visible and editable. A game can safely accept “please enter at the station” as a hint. It must independently verify “this person owns the station.”

[Group teleport calls](https://github.com/Roblox/creator-docs/blob/c8bbcdb645a1c1530019f35c33c5dcc8d6668d81/content/en-us/reference/engine/classes/TeleportService.yaml#L700-L705) are limited to one Roblox experience. A [failed handoff](https://github.com/Roblox/creator-docs/blob/c8bbcdb645a1c1530019f35c33c5dcc8d6668d81/content/en-us/reference/engine/classes/TeleportService.yaml#L1110-L1115) can be reported per player. For a future four-person Door party, ask the destination for four temporary seats, get each player’s consent and release stranded seats. If only three are available, offer another round before anyone leaves.

### An upload can succeed while a release must fail

Roblox’s [asset creation prompt](https://create.roblox.com/docs/projects/assets/in-experience-asset-creation) supports an in-game image flow. That specific API does not accept arbitrary model packages. Its broader [upload API](https://create.roblox.com/docs/cloud/guides/usage-assets) returns an operation to check. [Asset privacy](https://create.roblox.com/docs/projects/assets/privacy), [draft status](https://create.roblox.com/docs/projects/assets/draft-status) and [moderation](https://create.roblox.com/docs/projects/assets#asset-moderation) answer different questions.

For Door, keep sign v2 visible while v3 is under review. Check permission for every texture in the market before release. If two builders start at revision 7, approving one as 8 should flag the other for a new review. Restoring an old market creates a new revision and must still respect takedowns.

### A coding agent needs a smaller permission than its human

[Roblox Studio’s MCP integration](https://create.roblox.com/docs/studio/mcp-open-cloud) brokers requests for each game. It can limit upload folders and HTTP destinations. The agent cannot grant itself more permissions.

A player’s agent should be able to inspect the plot, check placements, preview and submit one proposal. An owner’s release tool separately reviews and publishes the exact version. Keep credentials inside the tool. Treat player comments, file names and imported descriptions as content. An instruction embedded in a sign has no authority.

### A kit reduces risk but doesn't eliminate it

Roblox distinguishes [assembling existing 3D assets from free-form drawing](https://github.com/Roblox/creator-docs/blob/c8bbcdb645a1c1530019f35c33c5dcc8d6668d81/content/en-us/production/promotion/content-ratings.md#L1043-L1060). [Its safety guide](https://create.roblox.com/docs/safety) calls out risky combinations. [Editable signs can become chat](https://create.roblox.com/docs/chat/guidelines#ugc-text-and-editable-text). Even an allowed set of tiles can form something unacceptable.

Start with local drafts and invited builders. Review the composition and the paths through it. Before accepting public uploads, give players a way to hide and report a specific revision, identify the responsible operator, handle rights disputes and appeals, and account for deletions. Roblox’s particular eligibility rules apply on Roblox. Independent hosts need their own assessment.

### Distribution and money have different failure costs

Roblox distinguishes [in-game suggestions](https://create.roblox.com/docs/production/recommendation) from [platform discovery](https://create.roblox.com/docs/discovery). A handpicked door or a link to a challenge can distribute an independent game before a global catalog exists. Count an arrival when the player gains control. Treat a plain link as a click unless the destination reports more.

A marketplace is a much larger commitment. Roblox’s [receipt documentation](https://github.com/Roblox/creator-docs/blob/c8bbcdb645a1c1530019f35c33c5dcc8d6668d81/content/en-us/reference/engine/classes/MarketplaceService.yaml#L2354-L2386) describes two servers processing one purchase and an acknowledgment getting lost. Before charging for a district, someone must own duplicate prevention, refunds, access revocation, licensing, revenue splits and dispute resolution. Keep these out of the first experiment.

## A practical order for the first trials

1. **A door and an offline plot.** Give a developer one existing game, one exit and one small buildable area. A second person or agent should be able to design a playable block without the project files. Verify the door and the return trip. Check that a blocked station is rejected.
2. **Invite and review.** Offer private draft storage, an in-game comparison, an approval tied to a revision and a way to undo it. Test two conflicting submissions and a failed download. This is the first hosted service I’d test with creators.
3. **A sign, then an audience.** Test a small image host with explicit permissions and takedowns. Let builders point friends at the exact released block. A separate challenge link can serve single-player games with no editable scenery.
4. **Shared sessions only when requested.** Add queues and destination reservations for games with their own multiplayer. Keep a single-player fallback for viewers arriving late.

Measure time to a first working exit, time to the first accepted contribution, edits required in the game loop, the fraction of visitors who gain control, and whether an update breaks old layouts. Suggested trial targets are under ten minutes for a link and under one hour for a first layout in an existing game with ready-made pieces. These are hypotheses to test with outside developers.

## How to check the research

The [requirements file](platform/requirements.json) records 54 decisions across ten areas. Each entry separates the Roblox observation, a proposed Door requirement and an acceptance test. Each has a primary owner and a phase. Twelve form the first trial. The rest apply to specific add-ons, public operation or later work. The baseline is [Door at 30fc6dd](https://github.com/mwufi/openworld/tree/30fc6ddd37bf4259dd86425e958774b6c5aa4137). A working label refers to the essential behavior in that snapshot. The tests describe how to evaluate each requirement. Most still need implementation or independent testing.

The evidence includes 122 line ranges from 83 guides and class references at [Roblox’s December 26, 2026 revision](https://github.com/Roblox/creator-docs/tree/c8bbcdb645a1c1530019f35c33c5dcc8d6668d81/content/en-us). The [cloud inventory](platform/cloud.json) separately counts 1,264 method and path pairs across 1,078 paths and 41 primary feature groups in the [published OpenAPI file](https://github.com/Roblox/creator-docs/blob/c8bbcdb645a1c1530019f35c33c5dcc8d6668d81/content/en-us/reference/cloud/openapi.json). Each operation counts once by primary feature. Multiple tags do not inflate the total. The file includes 35 operations marked deprecated. Stability tags mark 713 experimental, 168 beta, 65 stable and leave 318 unspecified. These are document counts. They tell us little about live availability, actual usage or how many APIs Door needs.

Run the following with Node 24 in a Door checkout. The second check uses a local clone of Roblox’s documentation that contains the pinned commit. It verifies line ranges and recomputes the counts without calling any live Roblox services.

```sh
node tools/check-study.mjs
node tools/check-study.mjs /path/to/creator-docs
```
