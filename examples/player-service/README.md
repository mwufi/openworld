# Door identity provider

A game can link to another world and accept anonymous travelers with this entire service offline. Opt in here for a persistent player. There’s no RPC node, gas, transaction, or shared game engine.

Run `docker compose up --build --wait api` from the repository root. To run without Docker, use Node 24 and run `npm ci && npm start` from this directory. Run `npm test` here for the HTTP tests. [Discovery](http://localhost:8084/.well-known/door-provider.json) lists the issuer, trusted browser origin, supported methods, scopes and public key endpoint.

## For an existing game backend

Keep your own users, saves and matchmaking. A player who approves your origin can give you a five-minute signed ticket. Verify it with your existing JWT library and map the pair of issuer and subject to a local user. [This example](examples/verify.js) uses `jose`. For guests, returning players and sessions as well, copy the [game accounts middleware](../accounts/).

```js
const verify = gameVerifier('http://localhost:8084', 'http://localhost:8082')
const { issuer, subject } = await verify(ticket)
```

Use a configured issuer, the exact game origin as audience, type `door+jwt`, algorithm ES256 and the issuer’s JWKS. Require expiration. Each player has a different random subject per game origin. Two games that share an origin share a trust boundary. Put unrelated games on different origins.

To request just the ID in a live game, put `"permissions": ["identity"]` in your manifest. Ask with `await door.connect()` when the player chooses to sign in. Use `const { token } = await door.ticket()` for the credential. This permission doesn't expose a name, color, keepsake, save or score.

An offline verifier will accept an unexpired ticket even after sign-out. For live checks, send the ticket to `GET /v1/player` at the trusted provider and compare the returned world and issuer to your configuration. Revoking a grant or ending a session invalidates API access immediately. Revocation leaves saves intact. A player who approves the same game again keeps the same subject, so the game can find their old stats. Deleting the Door account removes it for good.

Open Door tabs on the same browser origin use BroadcastChannel to signal account permission changes. Each tab drops the affected game’s cached access and requests fresh grants from the provider. Guest tabs use the browser’s storage events. This can’t recall data a game already received. Tabs on other devices or with cross-tab communication disabled should reload to see the latest settings.

## Sign in from an existing website

Try the [Neon Rally drivers’ club](http://localhost:8083/club/) after starting Compose. It’s a regular page on the game’s origin. Its entire integration is in [club.js](../rally/club/club.js). The [optional helper](../../sdk/login.js) works without the rest of Door.

```js
import { signInWithDoor } from './login.js'
const login = signInWithDoor('http://localhost:8084')
const player = await login.finish()
if (player) await createYourSession(player.ticket)
else signInButton.onclick = () => login.begin()
```

Implement `createYourSession` on your server using the verifier above. Trust the verified ticket, never the ID in client code. Use a dedicated callback page without third-party scripts or referrers, and omit callback query strings from logs. Serving this page doesn’t require a manifest or an iframe.

For an existing OAuth client, use the [authorization server metadata](http://localhost:8084/.well-known/oauth-authorization-server). This is a public Authorization Code client with PKCE. It returns a bearer access token, with no refresh token or OpenID Connect ID token.

1. Set `DOOR_REDIRECTS` on the provider to a JSON array of exact HTTPS callback URLs, for example `["https://play.example/door/"]`. Use a path without query or fragment. Loopback HTTP is supported for development. Compose registers only the drivers’ club.
2. Use the game origin as `client_id`, the registered `redirect_uri`, `response_type=code`, `scope=identity`, a fresh random `state` of at least 16 characters, and a fresh S256 PKCE challenge. Navigate to the advertised authorization endpoint. The configured Door browser shows the game origin and asks the player to approve.
3. Verify the returned `iss` and `state` against your original request. Exchange the code at `POST /oauth/token` within 60 seconds using form fields `grant_type=authorization_code`, `client_id`, `redirect_uri`, `code` and `code_verifier`. A restart cancels pending codes.
4. Verify the returned `access_token` as a game ticket or call `GET /v1/player`. The subject is the same as in a live game on this origin. This token only authorizes identity, even if the player has given the embedded game other permissions.

The consent page uses the provider configured by the deployment. It never takes its issuer from the game. Keep it top-level and isolated from games with a `frame-ancestors 'none'` content security policy.

## Game API

Use JSON requests and `Authorization: Bearer <game ticket>`. The provider derives the game and player from the ticket. A browser may call these endpoints from the ticket’s origin or the configured client. Never send a player’s provider session to a game.

| Method and path | Scope | Behavior |
| --- | --- | --- |
| GET /v1/player | Any grant | Subject, world, issuer and permissions. Adds display name and color with `profile`. |
| GET /v1/save?slot=main | saves | Returns version 0 and null data for an empty slot. |
| PUT /v1/save?slot=main | saves | Send `{version, data}` with an object or null. Reload on 409. Each game gets 32 slots of 64 KiB per player. |
| GET /v1/inventory | inventory | List keepsakes from all games, including the issuing origin and verification status. |
| POST /v1/items | souvenirs | Send `{id, name, icon}`. Repeating the same id at one origin is idempotent. |
| GET /v1/scores?board=main | scores | Read the top 20 opt-in personal bests in this game. |
| POST /v1/scores | scores | Send `{board, score}` with a nonnegative integer. Higher wins. |

Scores and ordinary keepsakes are player-reported and unsuitable for trading or ranked competition. To vouch for a keepsake, configure `DOOR_GAME_KEYS` on the provider as a JSON map of exact origin to high-entropy secret (at least 32 characters). The issuing **game server** sends its own secret as `X-Door-Game-Key` alongside the player’s game ticket. Never bundle the secret in a web export. A verified record means this provider checked that issuer. Consuming games decide how to use it.

## Trusted client API

Only the trusted top-level client should hold the 12-hour session token. Use the configured client origin for these JSON requests. The issuer accepts a single browser origin per deployment. The bearer token authenticates an account. CORS constrains which websites can access it in a browser.

1. POST `/v1/auth/challenge` with `{method, name?, color?}`. The name and hex color (for example `#55d5b2`) only set the initial profile for a new account. Select `register` for a discoverable, user-verified passkey or `passkey` to sign in. Pass the returned `options` to WebAuthn. For `wallet`, also pass `address` and numeric `chainId`. Sign the exact EIP-4361 message with `personal_sign`. This implementation supports externally owned Ethereum accounts, including on Base (8453). Contract wallets need a separate verifier.
2. POST `/v1/auth/verify` with `{id, response}` where response is the WebAuthn JSON response or wallet signature. Challenges are single-use for three minutes. To attach a new passkey or wallet, send the current session bearer to both calls.
3. Use the session bearer for GET or PATCH `/v1/me` (name and color), GET `/v1/me/inventory`, GET `/v1/grants`, and PUT `/v1/grants` with `{world, scopes}` after showing the origin and obtaining permission. Pass an empty list to revoke. POST `/v1/tickets` with `{world}` for a short-lived game credential.
4. GET or PUT `/v1/journal` using the save format for the player’s private navigation data. GET `/v1/export` to download profile, saves, grants, scores and inventory. DELETE `/v1/session` to sign out. DELETE `/v1/me` with `{confirm: player.id}` permanently erases the account.

## Optional travel parties

Press **M** in Door. Choose a party name, then start a party or join with a link or code. Your party name is separate from your profile. Open a second tab on the same installation to try both sides. Players see a location marker for friends in the same world and can choose to visit a friend’s game. Each game still owns its simulation and matchmaking. A local invite only works with that local installation.

The trusted browser opens `/v1/party` over WebSocket after the player opts in. The first JSON message is `{"type":"join","name":"Mira","color":"#adef92"}`. Include an existing `code` to join. The server replies with `joined`, a random member ID, a 16-character invite code and a list of peers. Send `position` with `world` (origin and public path only) and `x,y,z` in meters, at most 10 times per second. Other clients receive `peer` updates and `left` events. Disconnect to leave.

Names are unverified. Treat the code as a private invite and use only public paths for worlds. Anyone with the code can join until the last person leaves. Up to eight members share their name, color and location with the service and each other. No session token is needed. The server holds rooms in memory and drops empty rooms. Use WSS through a reverse proxy that supports WebSocket upgrades on public sites.

## Hosting

Set `DOOR_CLIENT` and `DOOR_ISSUER` to exact HTTPS origins without a trailing slash. Development uses http://localhost:8080 and http://localhost:8084. Serve both over TLS in production. The client hostname is the WebAuthn relying party ID. Changing it can require a new passkey. Use the provider’s origin as part of every identity, even if two providers accept the same wallet.

Keep the SQLite volume private and back it up. It holds player data, public login credentials, session hashes and the provider’s JWT signing key. Compose stores it in the `players` volume. This is a single-process reference implementation. `server.js` runs it on Node and [player-worker.js](../../deploy/player-worker.js) runs the same routes on Cloudflare. Plan key rotation, backup and recovery, abuse controls, audit logging and data policies before public deployment.
