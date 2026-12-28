# Run an invite-only Workshop

The [default Compose file](../compose.yaml) binds to loopback and offers local project creation. For a small group of trusted creators, use [compose.workshop.yaml](../compose.workshop.yaml) with your own HTTPS reverse proxy. It has a separate project name and data volume. No DNS, certificates, public site, cloud account or bucket are provisioned.

## Start the service

Use a dedicated origin. It holds owner keys in browser storage. Never serve creator HTML, custom game scripts or analytics on that origin. Run one Workshop process against one local volume.

```sh
export WORKSHOP_ORIGIN=https://workshop.example
export WORKSHOP_ADMIN_KEY="$(openssl rand -hex 32)"
docker compose -f compose.workshop.yaml up --build --wait
```

Replace the example address with your domain. Store the random key in your secret manager and reuse it on later starts. Only administrators should have access to Docker, the container environment and expanded Compose configuration. Keep environment files out of source control. The service accepts a random operator key of 32–192 URL-safe characters.

Forward the HTTPS origin to `127.0.0.1:8087`. Preserve the original Host, Origin, CORS, ETag, Range and security headers. Avoid redirects and shared caching of private responses. Redact Authorization in all logs. Limit body sizes and request rates at the proxy. The service also limits a socket address to 120 writes and 1,200 reads per minute per listener. Behind a proxy those limits may cover everyone together. The service ignores forwarded client IPs.

To serve Night Market too, configure three more distinct bare HTTPS origins before starting. Proxy `MARKET_ORIGIN` to `127.0.0.1:8088`. Point `RALLY_ORIGIN` to an independently hosted copy of Neon Rally and `BROWSER_ORIGIN` to your Door viewer. Without those sites, leave all three unset. The editor, integration downloads and HTTP API still work. Change the host ports with `WORKSHOP_PORT` and `MARKET_PORT` if needed.

Check the provider from a different machine with Node 24.

```sh
node tools/check-workshop.mjs "$WORKSHOP_ORIGIN/v1/projects/market" examples/market/kit.json --media
```

## Invite a creator

Keep the operator key on the operator's computer. With the same two environment variables, run

```sh
node tools/workshop.mjs invite-creator ../private-friend-link
```

Send only the contents of the new private text file to your friend. They can use the link within 24 hours to start one project. A failed validation doesn’t spend it. Their browser gets the owner key and offers to back it up. The operator can revoke unspent links and remove projects. The operator API doesn’t return owner keys or expose draft review. A person with access to the underlying database can read its contents.

Use the [HTTP contract](PROTOCOL.md) to list or revoke links. Changing the operator secret alone does not cancel outstanding invites. Close them explicitly. Test link expiry, key recovery, reporting and project removal before opening a service to a community. Keep creation restricted to people you trust. The initial version is public and there is no automated moderation.

## Storage and rendering

The `districts` volume contains SQLite in WAL mode with release history, texture pixels, private proposals, key digests and a manifest of cached media. The default cache is `/data/objects`. A fresh cache can regenerate from the database.

For an optional S3-compatible cache, create a private bucket and give the server GetObject, PutObject and DeleteObject on a dedicated prefix. Configure these variables for the hosted Compose file. Use a path-style endpoint that supports AWS Signature V4.

| Compose variable | Example or use |
| --- | --- |
| `WORKSHOP_S3_ENDPOINT` | `https://s3.us-west-2.amazonaws.com`, with no path or trailing slash |
| `WORKSHOP_S3_BUCKET` | Your private bucket |
| `WORKSHOP_S3_PREFIX` | Defaults to `door`. Use a distinct prefix per provider and environment. |
| `WORKSHOP_AWS_REGION` | `us-west-2` |
| `WORKSHOP_AWS_ACCESS_KEY_ID` and `WORKSHOP_AWS_SECRET_ACCESS_KEY` | Restricted credentials supplied by the operator |
| `WORKSHOP_AWS_SESSION_TOKEN` | Optional session token for temporary credentials |

Compose maps the `WORKSHOP_AWS_*` settings to the process's standard `AWS_*` variables. Renew temporary credentials before they expire. Clients only see Workshop URLs. The cache verifies stored bytes by SHA-256, rebuilds missing objects and retries cleanup. Check bucket retention and versioning separately. Old provider volumes, backups, third-party caches and downloaded copies have their own lifetimes.

The renderer uses a built-in scene and an allowlist of pieces. Unknown kits get a footprint diagram. FFmpeg receives raw pixels and creates a silent H.264 clip. The first request can take longer. Set `WORKSHOP_VIDEO=0` to offer stills only. Games need no WebGL support to display these assets. No untrusted executable or remote game URL is sent to this renderer.

For an in-engine video, [record the game](../PROTOCOL.md#record-a-preview) on its own trusted build worker. Publish that clip on the game origin.

If you allow [history imports](PROTOCOL.md#move-a-published-history), configure your proxy for up to 48 MiB on `POST /v1/projects/import` only. A buffering proxy can receive slower uploads before forwarding to the server. Keep the 384 KiB limit for ordinary JSON. Each import makes an independent public copy. Check that the creator has the right to republish old versions.

## Back up and restore

Take a consistent snapshot while the service is running. Give the backup a unique filename and protect it as private data. Allow room for another copy of the database on the volume during backup.

```sh
umask 077
backup="districts-$(date -u +%Y%m%dT%H%M%SZ).sqlite"
docker compose -f compose.workshop.yaml exec -T workshop node backup.js > "$backup"
```

Keep the file only when the command succeeds. The exporter runs a SQLite quick check before streaming. Move backups off the host, encrypt them and test restoration. For the local demo omit `-f compose.workshop.yaml` throughout.

Restore into a **new, empty** test volume on a separate Compose project. Use an isolated cache prefix or disable the S3 variables while testing. This command refuses to overwrite an existing database.

```sh
docker compose -p door-recovery -f compose.workshop.yaml run --rm -T --no-deps \
  --entrypoint node workshop -e '
    const fs = require("node:fs")
    const { pipeline } = require("node:stream/promises")
    pipeline(process.stdin, fs.createWriteStream("/data/workshop.sqlite", { flag: "wx", mode: 0o600 }))
      .catch(e => { console.error(e.message); process.exitCode = 1 })
  ' < "$backup"
```

Check the recovered data before routing traffic to it. An older backup can bring back removed content or credentials. Reconcile removals and revocations, choose unused ports and verify a known release with the checker. Never copy just the main SQLite file from a live WAL database.

## Run from source

Use Node 24, npm and FFmpeg with libx264. From the repository root, run

```sh
npm ci
npm ci --prefix workshop
npm run build:workshop
WORKSHOP_DEMO=1 node workshop/server.js
```

This serves the local editor and API. For the sample game, add `MARKET_ORIGIN=http://localhost:8088` and run the demo sites on their default ports. For API-only use, the editor build is optional. Run `npm test --prefix workshop` to check storage, permissions, rollback, the CLI, backup and rendering. After building the editor, `npm run test:creator` tests restricted onboarding with Chromium. The [root README](../README.md) lists end-to-end checks.
