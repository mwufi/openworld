# Host the public viewer

One static viewer can open every Door game. `cloudflare.mjs` publishes it to Cloudflare Workers as `door-viewer`, with Sky Garden, Azure Coast and Neon Rally as `door-garden`, `door-coast` and `door-rally`. Each game keeps its own origin. This is the guest edition, so it has no accounts, database or secrets.

## Deploy from GitHub

1. In Cloudflare, create an API token from the **Edit Cloudflare Workers** template.
2. In this repository's **Settings → Secrets and variables → Actions**, add it as `CLOUDFLARE_API_TOKEN` and add your account ID as `CLOUDFLARE_ACCOUNT_ID`.
3. Run the **Deploy the public viewer** workflow. It also runs when the viewer or a game changes on `main`.

Without the secrets, the workflow skips the deployment.

## Deploy from your computer

With Node 24 and Godot, run `npm ci`, `npm run build:garden` and then `node deploy/cloudflare.mjs` with the same two variables set. Pass `--prepare` to only write the sites to `dist/cloudflare/`.

To use your own domains, set `BROWSER_ORIGIN`, `GARDEN_ORIGIN`, `COAST_ORIGIN` and `RALLY_ORIGIN`, and attach each domain to its Worker in Cloudflare.
