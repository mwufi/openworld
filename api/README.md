# Door identity provider

A game can link to another world and accept anonymous travelers with this entire service offline. Opt in here for a persistent player. There’s no RPC node, gas, transaction, or shared game engine.

Run `docker compose up --build --wait api` from the repository root. To run without Docker, use Node 24 and run `npm ci && npm start` from this directory. Run `npm test` here for the HTTP tests. [Discovery](http://localhost:8084/.well-known/door-provider.json) lists the issuer, trusted browser origin, supported methods, scopes and public key endpoint.

## For an existing game backend

Keep your own users, saves and matchmaking. A player who approves your origin can give you a five-minute signed ticket. Verify it with your existing JWT library and map the pair of issuer and subject to a local user. [This example](examples/verify.js) uses `jose`.

```js
const verify = gameVerifier('http://localhost:8084', 'http://localhost:8082')
const { issuer, subject } = await verify(ticket)
```

Use a configured issuer, the exact game origin as audience, type `door+jwt`, algorithm ES256 and the issuer’s JWKS. Require expiration. Each player has a different random subject per game origin. Two games that share an origin share a trust boundary. Put unrelated games on different origins.

An offline verifier will accept an unexpired ticket even after sign-out. For live checks, send the ticket to `GET /v1/player` at the trusted provider and compare the returned world and issuer to your configuration. Revoking a grant or ending a session invalidates API access immediately. Revocation leaves saves intact. Reconnecting after revocation creates a new subject.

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

1. POST `/v1/auth/challenge` with `{method, name?}`. Select `register` for a discoverable, user-verified passkey or `passkey` to sign in. Pass the returned `options` to WebAuthn. For `wallet`, also pass `address` and numeric `chainId`. Sign the exact EIP-4361 message with `personal_sign`. This implementation supports externally owned Ethereum accounts, including on Base (8453). Contract wallets need a separate verifier.
2. POST `/v1/auth/verify` with `{id, response}` where response is the WebAuthn JSON response or wallet signature. Challenges are single-use for three minutes. To attach a new passkey or wallet, send the current session bearer to both calls.
3. Use the session bearer for GET or PATCH `/v1/me` (name and color), GET `/v1/me/inventory`, GET `/v1/grants`, and PUT `/v1/grants` with `{world, scopes}` after showing the origin and obtaining permission. Pass an empty list to revoke. POST `/v1/tickets` with `{world}` for a short-lived game credential.
4. GET or PUT `/v1/journal` using the save format for the player’s private navigation data. GET `/v1/export` to download profile, saves, grants, scores and inventory. DELETE `/v1/session` to sign out. DELETE `/v1/me` with `{confirm: player.id}` permanently erases the account.

## Hosting

Set `DOOR_CLIENT` and `DOOR_ISSUER` to exact HTTPS origins without a trailing slash. Development uses http://localhost:8080 and http://localhost:8084. Serve both over TLS in production. The client hostname is the WebAuthn relying party ID. Changing it can require a new passkey. Use the provider’s origin as part of every identity, even if two providers accept the same wallet.

Keep the SQLite volume private and back it up. It holds player data, public login credentials, session hashes and the provider’s JWT signing key. Compose stores it in the `players` volume. This is a single-process reference implementation. Plan key rotation, backup and recovery, abuse controls, audit logging and data policies before public deployment.
