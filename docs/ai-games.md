# What Door could give an AI-built game

A creator finishes a race on stream and posts **“I scored 1,840. Can you beat me?”** A viewer taps the link, starts at the same line, and sends back a score. An hour later, the creator changes the track. The old link still runs the original challenge, and the stream link offers the new one.

This is a proposed experiment for independently hosted browser games, including ones written with Astra. It assumes a coding agent can edit a game and run tests. Door already supports links to entrances, guest play and optional scores. Pinning a challenge to a build, reserving seats and sending alerts are proposals.

See the [Roblox platform study](platform.md) for the underlying requirements and the [community roadmap](../ROADMAP.md) for current priorities.

## Which utilities are worth borrowing?

| Player or creator need | WeChat Mini Games | Roblox | What Door could offer |
| --- | --- | --- | --- |
| Bring someone straight into a moment | [Chat cards](https://developers.weixin.qq.com/minigame/dev/api/share/wx.shareAppMessage.html) and [score challenges](https://developers.weixin.qq.com/minigame/dev/guide/open-ability/tournament.html) | [Invites with launch data](https://create.roblox.com/docs/production/promotion/invite-prompts) and [teleports](https://create.roblox.com/docs/projects/teleport) | A web link to an exact challenge, checkpoint, or open seat. It works in chat, on a stream, or through a 3D door. |
| Keep progress across visits | [Login](https://developers.weixin.qq.com/minigame/dev/api/open-api/login/wx.login.html) and [scoped social scores](https://developers.weixin.qq.com/minigame/dev/api/open-api/data/wx.getFriendCloudStorage.html) | Player accounts and [persistent game data](https://create.roblox.com/docs/cloud-services/data-stores) | Play as a guest. Offer a cloud save at the first achievement. Let the player decide which games see a keepsake. |
| Play together | [Room and invitation APIs](https://developers.weixin.qq.com/minigame/dev/api/game-server-manager/wx.getGameServerManager.html) | [Server-run multiplayer](https://create.roblox.com/docs/projects/client-server) | Start with challenges that work at different times. Add seat reservations, queues, and parties for games that accept live players. |
| Bring players back | [Opt-in messages](https://developers.weixin.qq.com/minigame/dev/api/open-api/subscribe-message/wx.requestSubscribeMessage.html) and [game communities](https://developers.weixin.qq.com/minigame/dev/api/open-api/game-club/wx.createGameClubButton.html) | [Personalized discovery](https://create.roblox.com/docs/discovery) | Follow a creator, ask for a rematch, or get a single alert when a reported bug is fixed. |
| Improve the game | [Events](https://developers.weixin.qq.com/minigame/dev/api/data-analysis/wx.reportEvent.html) and [logs](https://developers.weixin.qq.com/minigame/dev/api/base/debug/RealtimeLogManager.html) | [Progress funnels](https://create.roblox.com/docs/production/analytics/funnel-events) and [Studio tools for coding agents](https://create.roblox.com/docs/studio/mcp) | Give the agent a failing checkpoint, the exact build, and a test it can run again. Let the creator approve a release or roll it back. |
| Earn revenue | [Rewarded ads](https://developers.weixin.qq.com/minigame/dev/api/ad/wx.createRewardedVideoAd.html) and [purchases where eligible](https://developers.weixin.qq.com/minigame/dev/api/midas-payment/wx.requestMidasPayment.html) | [Passes, products, subscriptions, private servers](https://create.roblox.com/docs/production/monetization) | Consider paid rooms and supporter benefits once players come back regularly. Keep purchase verification on a trusted server. |

## How little would each game have to do?

**A game with only a URL** can use a share page with a play button. That page could count clicks. Only the game can confirm when play actually starts. A link by itself gives Door no access to the game’s state.

**A single-player game** supplies a safe starting scenario and a result. In [Neon Rally](../examples/rally/site/race.js), the track is fixed and the finish handler already submits a score. Add a challenge button there. Store the build, track, target, and scoring rule together. A private results page can compare that group’s runs. A ghost would require recording a path separately.

The next two examples illustrate integration options in public games. Neither is a confirmed Door integration.

**A game with a server** can offer a seat. [Turbolido](https://github.com/cktang88/racing-game) already has eight seats, room codes, and a server that runs the race. If 200 viewers click, seven can join the creator. Others can queue for another heat or take a solo challenge if the game supports one. The server makes the final admission decision.

**A game with long-term progress** needs a stable home. [Café Days](https://github.com/cktang88/cafe-simulator) saves in the browser and offers export. A creator could add cloud sync and test that yesterday’s café opens after today’s update. Give each game its own stable origin. Keep previews and forks away from production saves.

## What the coding agent should get

> Add a challenge after the first race. Open it as a guest in a clean browser. Verify that both players get the same track, that the guest can finish, and that the creator can see the result.

Give the agent a local test command and a structured result for each step. For a player-submitted bug, attach the build, checkpoint, and relevant error with permission. Treat player text as feedback. Keep publishing credentials out of the game and require the creator to approve a release. If an old build is unavailable, retire its challenge clearly so different rules never share a leaderboard.

## What to prove first

[Door today](../ROADMAP.md) has guest travel, optional identity, cloud saves, keepsakes, scores, and party presence. The [reference service](../examples/player-service/README.md) accepts player-reported scores. Keep the first experiment casual and prize-free.

Compare a plain game link with a challenge link shared by the same creator. Measure how many recipients start, finish, and send a challenge back. Then try it in an independently built game without changing Door’s browser. That second integration is the test of whether the feature belongs in the protocol.
