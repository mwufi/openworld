# Door Workshop 1

A game reads a release anonymously. A contributor proposes data, the owner approves it, and the server publishes a new numbered release. Separate services can implement just the public read paths. No project lookup service is required.

[Running OpenAPI 3.1 document](http://localhost:8087/openapi.json) · [Schema source](contract.js) · [Public checker](../tools/check-workshop.mjs) · [Layout rules](../market/) · [CLI](../tools/workshop.mjs)

## Discover and read

Fetch `GET /.well-known/door-workshop.json` on the chosen origin. The reference service advertises `protocol` as `door-workshop/1`, its own bare `origin`, `projects` as `/v1/projects`, supported `formats` including `door-plot/draft-1`, creation mode, media, invite scopes and limits.

A project URL is `https://workshop.example/v1/projects/PROJECT_ID`. IDs have 16 URL-safe characters. The reference sample uses the special ID `market`. Use HTTPS, with HTTP allowed on loopback. All reads below are relative to that project URL. Use no credentials, query strings or redirects. Public files support anonymous CORS, GET and HEAD. The reference host sets an ETag and revalidates so removal takes effect.

| Suffix | Content |
| --- | --- |
| Empty | Latest approved district with `protocol`, `id`, `name`, `published`, `revision`, `kit`, `layout`, `assets` and optional `preview`. |
| `/revisions/N` | A particular release. Every suffix below works here as well. |
| `/layout.json` | A draft-shaped layout with its `base` set to the release number. |
| `/source` | A portable snapshot including raw approved RGBA textures. No keys or private notes. |
| `/unreal.json` | Data Table rows in centimeters, +Z up and clockwise yaw in degrees from +X. |
| `/assets/NAME.png` | An approved texture. Public image descriptors include `width`, `height` and its origin-relative versioned `href`. |
| `/poster.png` and `/tour.mp4` | Optional previews. Follow only advertised paths. A clip shows the route through the approved layout. |

Read the head once, then fetch files from the numbered release it names. A response for version 8 uses `kit.revision = layout.base = revision = 8`. For example, a sign would have `href` set to `/v1/projects/PROJECT_ID/revisions/8/assets/sign.png`. Older releases stay addressable until project removal. A rollback creates a new numbered release.

For a small independent implementation, serve the discovery document, a district, its pinned copy and the matching layout. Try `node examples/tools/check-workshop.mjs PROJECT_URL kit.json --media` against it. Without a local kit, the checker only tests consistency with the provider's sample. The game always needs its own trusted kit.

## Write and review

Send JSON over the issuing origin. Use `Authorization: Bearer KEY` for private access. Never forward a key to another host or send it through a URL query. Private API operations have no cross-origin browser access. A game's ordinary player account gives no publishing permission.

`POST /v1/projects` accepts an empty object to copy the example or `{ name, kit, layout, assets }` for a new district. The default response contains `{ id, revision, ownerKey }`. To save the owner key before sending a request, use [owner recovery](#recover-a-new-project). Only the loopback demo offers creation without a key. Elsewhere use the operator or a one-project creator key. The initial release is public.

| Method and project suffix | Who | Result |
| --- | --- | --- |
| `GET /access` | Owner or contributor | Current role and base. A contributor also sees invite ID, scope, expiry and previous submission ID if used. |
| `POST /invites` | Owner | Send `{ base, scope }`. Returns a one-use `key` plus `id`, `base`, `scope` and `expires`. |
| `DELETE /invites/ID` | Owner | Revokes the invite and removes a pending proposal from it. |
| `POST /proposals` | Owner or contributor | Send `{ layout, note, assets? }`. Get `{ id, base, cost }`. An invalid proposal doesn’t spend the invite. An identical retry of a pending proposal returns its ID. |
| `GET /review` | Owner | Returns `history`, `proposals` and unexpired `invites`. No raw secrets. |
| `GET /proposals/ID` | Owner | The exact proposed layout, merged texture data, base and note. |
| `GET /proposals/ID/merge` | Owner | Combine a stale proposal with the current version for review. Includes `from`, current `base`, merged layout and assets and a `merge` checksum. No writes. |
| `DELETE /proposals/ID` | Owner | Reject a proposal without changing the current release. |
| `POST /proposals/ID/publish` | Owner | Send `{ base }`. Compare the reviewed and current revisions in a single transaction. Retrying a successful publish returns its original revision. |
| `POST /restore` | Owner | Send `{ revision, base }`. Copy a past release into the next revision. |
| `POST /rotate` | Owner | Send `{ nextOwnerDigest }` to activate a key you’ve saved. Replacing the owner key closes invites and deletes private proposals. |
| `DELETE` on the project | Owner or operator | Remove all versions, pending proposals and invites. Previously downloaded copies remain with recipients. |

A contributor scope is `district` (default), `layout` or `texture:NAME`. An art invite can change one named texture and must preserve the layout. Omitted texture slots keep their current contents. Set a slot to `null` to remove it. Each image is `{ width, height, rgba }` with canonical base64 bytes in row order from the top left, four 8-bit RGBA channels per pixel. Owners review the merged result.

A private editor invite uses `/p/PROJECT_ID#invite=KEY`. A creator invite uses `/#create=KEY`. The editor removes the fragment before other navigation and keeps an unused link in session storage when available. Treat the entire link as a secret. Use `POST /v1/creator-invites` with `{}` to issue one, `GET` on the same path to list unspent IDs, and `DELETE /v1/creator-invites/ID` to revoke. These are operator actions. A creator can check their own link with `GET /v1/creator-invites/access`.

## Recover a new project

If discovery advertises `ownerRecovery: true`, a client can keep access even if the response to `POST /v1/projects` or `POST /v1/projects/import` never arrives. This feature is optional for other providers.

1. Generate a fresh owner key and compute its digest as described [below](#replace-an-owner-key). Save the key privately with the issuing origin before sending the request.
2. Add the `Door-Owner-Digest` request header containing the 64 lowercase hex characters. Use the usual creation credentials and body. The server assigns the project ID. A successful response is HTTP 201 with only `{ id, revision }`. If the provider returns `ownerKey`, it generated the key itself. Save the returned key and check that your proxy forwards the header.
3. If the reply is lost, send `GET /v1/owned-project` to the same origin with the saved `dwo_` key in the bearer header. HTTP 200 returns `{ id, revision }` for the matching project and its current release. Save the project URL and key together. This read works for any active owner key, including one generated by the server.

The lookup accepts only an owner key. Missing credentials return HTTP 401 and an unrecognized key returns HTTP 403. A request might still be in progress, so keep the saved key and check again before retrying. Never automatically repeat an upload. If discovery omits this feature, keep the original creation response safe.

Malformed digests return HTTP 400. Each active project must have a distinct owner key. Trying to create, import or rotate into a key another project uses returns HTTP 409 without spending a creator invite or changing either project. After rotation or deletion the old key no longer locates the project. Always generate a fresh key.

## Replace an owner key

1. Generate 32 bytes with a cryptographically secure random source. Encode them as unpadded base64url and prefix the result with `dwo_`. Save the full key privately alongside the current key before requesting a change.
2. Authenticate `POST /rotate` with the current key. Set `nextOwnerDigest` to the lowercase hex SHA-256 of the new key’s UTF-8 text, including `dwo_` and no newline. The response is `{ "rotated": true }`. The server stores only the digest.
3. If the reply is lost, check `GET /access` with the new key. Once it returns the owner role, keep the new key and discard the old one. If access is denied, check the original key. Keep both until you can confirm the result. Don’t automatically retry a write.

For older clients, sending `{}` still generates a key on the server and returns `{ ownerKey }`. Losing that response can lock you out. A provider that rejects `nextOwnerDigest` needs an update to support recovery.

## Combine independent edits

Suppose two builders start at version 7. After the owner publishes a stall change as 8, the original sign proposal still names 7. Request its `/merge` preview. Review the full combined layout and pixels against 8. Send `{ base: 8, merge: CHECKSUM }` to that proposal's `/publish`. The host recomputes the combination inside the publishing transaction. A missing or stale review cannot authorize the merge.

For an older offline proposal, an owner can submit the original layout, artwork edits and note to `/proposals` with an additional `mergeOnto` equal to the live version. That stages a new private proposal against the current version. Review it normally before publishing. Invited contributors cannot use this option.

The reference provider checks for a change on both sides of a tile or texture slot relative to the original version. Moving the same object twice can conflict even when the destinations differ. Unchanged slots retain their current contents. The combined district must still satisfy every placement, path, budget and image limit. If the combination fails, review the live district and submit a fresh edit. Simply overwriting a draft’s base can erase someone else's work.

## Move a published history

When discovery advertises `history.format` as `door-history/1`, an owner can fetch `GET /v1/projects/ID/history` with their key. The response uses `application/x-ndjson`. It fixes the head at the start of the download. It excludes unpublished changes, notes, invitations and secrets. The files contain every approved version, including earlier art that may no longer be live.

Send the file unchanged to `POST /v1/projects/import` as `application/x-ndjson`. Use the same creation permissions and optional [owner recovery header](#recover-a-new-project) as the destination's `POST /v1/projects`. The destination checks the whole history, validates each layout and texture and commits a fresh project in one transaction. HTTP 201 uses the same response format as project creation. Existing project URLs and keys stay unchanged. A failed validation doesn't consume a creator link. An import makes **all** included versions public.

The file is UTF-8 with one compact JSON object per line. Use LF after each record. Readers also accept CRLF and an omitted final newline.

1. The first record has `protocol` set to `door-history/1`, the original project `id` and `name`, and integer revision numbers `first` and `head`.
2. Each release from `first` to `head` is its public `/source` object with one extra field, `restoredFrom`. Use null for an ordinary release or the earlier revision number whose layout and art were restored. Every version uses the same kit except for its revision. Publication times are imported metadata.
3. The final record contains only `sha256`, the lowercase hex SHA-256 of all preceding bytes including the line breaks, normalized to LF. It detects accidental damage. Verify who sent a file separately.

Use at most 384 KiB per line, 48 MiB per file and 128 releases on the reference provider. The host accepts one upload at a time. Ordinary JSON requests keep their smaller limit.

## Limits and recovery

- Invites expire in 24 hours. Drafts expire after seven days. A successful release closes contributor invites and makes other pending proposals stale. Review a compatible combination or reapply the wanted changes to a fresh pull.
- The reference provider supports 100 owned projects, 128 releases per project, 24 current invites and 24 pending proposals per project. It allows 100 outstanding creator links. Timestamps use Unix milliseconds.
- Request bodies are at most 384 KiB, compact layout and kit together 192 KiB, total encoded textures 128 KiB, up to eight slots of at most 128 × 128 each. Posters are independent of clips. Video is optional for grids up to 256 cells.
- All errors have `{ error: { code, message, path? } }`. Check `401` for missing access, `403` for permission, `404` for a missing file or release, `409` for a stale or consumed request, `413` for size, `422` for invalid data and `429` for capacity or request limits. On `503` for video, the poster and data still work.
- Pin your release when reproducibility matters. Keep a playable local copy. A successful shape or route check cannot guarantee collision, image rights, content safety or performance in your game.
