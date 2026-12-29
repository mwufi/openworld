# Host the public viewer

One static viewer can open every Door game. `cloudflare.mjs` publishes it to Cloudflare Workers as `door-viewer`, with Sky Garden, Azure Coast and Neon Rally as `door-garden`, `door-coast` and `door-rally`. Each game keeps its own origin. Sign-in runs as `door-players`, a copy of the [player service](../examples/player-service/) with its database in one Durable Object. Travel parties are off.

To publish without accounts, set `DOOR_GUEST_ONLY=1`.

## Deploy from GitHub

1. In Cloudflare, create an API token from the **Edit Cloudflare Workers** template.
2. In this repository's **Settings → Secrets and variables → Actions**, add it as `CLOUDFLARE_API_TOKEN` and add your account ID as `CLOUDFLARE_ACCOUNT_ID`.
3. Run the **Deploy the public viewer** workflow. It also runs when the viewer or a game changes on `main`.

Without the secrets, the workflow skips the deployment.

## Deploy from your computer

With Node 24 and Godot, run `npm ci`, `npm ci --prefix examples/player-service`, `npm run build:garden` and then `node deploy/cloudflare.mjs` with the same two variables set. Pass `--prepare` to only write the sites to `dist/cloudflare/`.

To use your own domains, set `BROWSER_ORIGIN`, `API_ORIGIN`, `GARDEN_ORIGIN`, `COAST_ORIGIN` and `RALLY_ORIGIN`, and attach each domain to its Worker in Cloudflare.

## Look after the accounts

- **Keep the addresses.** Passkeys belong to the viewer's hostname, and every player ID belongs to the service's address. Changing `BROWSER_ORIGIN` locks out passkeys. Changing `API_ORIGIN` makes every player new to every game.
- **Keep the `Players` class and its migration** in `cloudflare.mjs`. Deleting the `door-players` Worker or that class deletes every account.
- **Limits.** Each network address can create 30 accounts an hour. Each player can connect 256 games and store 8 MB of saves. Cloudflare's daily limits for your plan apply too. If they run out, sign-in stops until the next day and guests keep playing.
- **Sign-in from ordinary websites** needs each callback URL listed in `DOOR_REDIRECTS`. Games opened through a door don't.

## Restore the accounts

Cloudflare keeps 30 days of history for this database. Run the **Restore player accounts** workflow on GitHub, or the same command from your computer with the two variables set and `npm ci --prefix examples/player-service` done.

| Workflow action | Command | What it does |
| --- | --- | --- |
| `drill` | `node deploy/restore-accounts.mjs --drill` | Practices a restore and an undo on a throwaway copy, then deletes it. The live accounts aren't touched. |
| `count` | `… --count` | Counts the accounts and checks which past moments Cloudflare can find. Changes no accounts. |
| `restore` | `… 2026-12-29T03:00:00Z` | Puts every account back to that moment. |
| `undo` | `… --undo BOOKMARK` | Reverses a restore, with the bookmark it printed. |

A restore replaces the whole database. New accounts, saves and permissions from after that moment are lost, and accounts deleted since then come back, so delete those again. There's no way to restore one player.

The command creates a one-time key as a Worker secret and removes it when it finishes. The restore route doesn't exist without that key.
