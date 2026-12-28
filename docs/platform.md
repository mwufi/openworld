# What a one-day game needs from Door

Imagine a developer who finished a single-player city this morning. Tonight someone wants to add a night market. They should be able to do that without the developer sending them the project, installing a new engine or running a multiplayer simulation.

Two different kinds of extension make sense.

- **A door to a game.** Someone else can build an entire arcade in any engine. The city developer puts its URL on a cabinet. The destination decides where the player arrives and what they can do there.
- **A plot inside the city.** The city developer offers a few blocks, a list of pieces and a budget. A player or their coding agent arranges stalls, trees and signs. The developer can try the result in the actual game, publish it and restore an older version. The game still owns collision, quests, door targets and the art direction.

A sign can have a player-made texture. A stall can use a model the game already ships. Neither requires running someone else's code. A player who wants to invent new physics can build their own game and link it through a door.

## Lessons from Roblox

| Roblox reference | Design decision for independent games | What to test |
| --- | --- | --- |
| [Teleport destinations and access](https://create.roblox.com/docs/projects/teleport) | Separate the source's decision to link from the destination's admission rules. Start with a normal web link. Add a through-the-door view when both games support it. | Can a player return if the destination is unavailable? Can the destination reject a private entrance? |
| [Server selection and group limits](https://create.roblox.com/docs/reference/engine/classes/TeleportService#TeleportAsync) | Handle party presence, entry and simulation separately. A party marker doesn't reserve a seat. | Can the game decline a group before anyone leaves? What if one player disconnects? |
| [Asset upload and review](https://create.roblox.com/docs/cloud/guides/usage-assets) and [asset privacy](https://create.roblox.com/docs/projects/assets/privacy) | Separate submitting, reviewing and serving an asset. Make unpublished work private. Start with a small raster format that any engine can display. | Can an unrelated visitor fetch an unpublished image? Does removing an asset stop new downloads? |
| [Server-side validation](https://create.roblox.com/docs/scripting/security/client-server-boundary) | Describe allowed pieces and placements in data. Check them in the editor and again at the service. Give a builder permission to propose changes on one plot. | Can a builder block the entrance, add a script, place a hidden door, publish directly or overwrite another revision? |
| [Persistent game data](https://create.roblox.com/docs/cloud-services/data-stores) | Keep shared scenery separate from personal saves. Pin a revision while the player is in a district. | Does an old save still load when a district is replaced? Can the game fall back to its own scenery offline? |
| [Studio tools for coding agents](https://create.roblox.com/docs/studio/mcp) | Give agents the same rules as people, a machine-readable draft and a check they can run locally. Keep publishing authority with the person running the game. | Can a fresh agent propose a valid change without project files, a reviewer key or access to other players? |

## What to standardize

Agree on how to describe an entrance or editable area, identify a revision and return a useful error. Leave the shape of a stall, the choice of trusted art, level progression and release policy to each game. A Three.js scene and an Unreal level can interpret the same placement differently.

For the first public trial, ask an independent developer to add one exit and one editable plot to a game they already have. Measure the time to a working exit and to the first contribution they actually keep. Ask which changes required touching the game loop. Use those answers to decide what belongs in the next SDK.

Before opening submissions to strangers, plan for reports, moderation, attribution, takedowns and storage costs. An invitation and a manual review are a reasonable start for friends. They don't cover a public marketplace.
