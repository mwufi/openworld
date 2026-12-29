# Releasing the SDK

The SDK in [`sdk/`](../sdk/) is published to npm as `@mwufi/door`. Merging a pull request never publishes it. You start each release by hand, and nobody can install the new version until you approve it on npm.

The [Publish the SDK](../.github/workflows/publish-sdk.yml) workflow signs in to npm through [trusted publishing](https://docs.npmjs.com/trusted-publishers/), so there is no npm token to store in GitHub.

## Set up once

### 1. Prepare your npm account

1. [Create an npm account](https://docs.npmjs.com/creating-a-new-npm-user-account/) with the username `mwufi`. Your username is also your [scope](https://docs.npmjs.com/about-scopes/), which is what lets you publish `@mwufi/door`. If the username is taken but you can create an npm organization called `mwufi`, that works too. If neither is available, the package needs a new name.
2. [Turn on two-factor authentication](https://docs.npmjs.com/configuring-two-factor-authentication/). You need it to publish and to approve releases.

### 2. Publish the first version by hand

Trusted publishing can only be set up for a package that already exists, so the first version comes from your computer.

1. Remove the “Not on npm yet” note from [sdk/README.md](../sdk/README.md) and merge that. The README becomes the npm page and can't be edited after publishing.
2. On GitHub, open **Actions → Publish the SDK → Run workflow**. Keep the branch on `main` and leave **dry-run** ticked. Wait for it to pass.
3. In an up-to-date checkout of `main`, using Node 24, run:

   ```sh
   npm login
   npm whoami
   npm run pack:sdk
   npm publish ./dist/door.tgz --access public --dry-run
   ```

4. Read the list of files and the version. When they are right, run the last command again without `--dry-run`:

   ```sh
   npm publish ./dist/door.tgz --access public
   ```

npm asks for your second factor and then publishes. The package appears at [npmjs.com/package/@mwufi/door](https://www.npmjs.com/package/@mwufi/door). This first version has no [provenance](https://docs.npmjs.com/generating-provenance-statements/) record, because it was not built on GitHub. Later versions get one automatically.

Then update the places that say the SDK isn't on npm yet: [README.md](../README.md), [docs/README.md](README.md), [docs/llms.txt](llms.txt) and [docs/start/index.html](start/index.html).

### 3. Protect the GitHub environment

In the GitHub repository, open **Settings → Environments → New environment** and name it `npm`. Under **Deployment branches and tags**, choose **Selected branches and tags** and add the branch `main`. This stops a copy of the workflow on another branch from reaching npm. GitHub explains [environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) in more detail.

### 4. Add the trusted publisher

**Wait until you are ready to make the second release.** A new trusted publisher expires if it isn't used successfully within two days. If it expires, delete it and add it again.

On npmjs.com, open the package, then **Settings → Trusted Publisher → GitHub Actions**, and enter:

| Field | Value |
| --- | --- |
| Organization or user | `mwufi` |
| Repository | `openworld` |
| Workflow filename | `publish-sdk.yml` |
| Environment name | `npm` |
| Allowed actions | Leave `npm publish` and `npm dist-tag` off. `npm stage publish` is always allowed. |

Check the spelling, because npm doesn't check these values until the first release. You can't edit them later, only delete and add them again.

On the same settings page, under **Publishing access**, choose **Require two-factor authentication and disallow tokens**, then select **Update Package Settings**. The workflow still works with this setting.

## Make a release

1. Change `version` in [`sdk/package.json`](../sdk/package.json) in a pull request and merge it.
2. Open **Actions → Publish the SDK → Run workflow** on `main`, with **dry-run** ticked. This runs the tests and lists the files, and sends nothing to npm.
3. Run it again with **dry-run** unticked. This sends the package to npm's [staging area](https://docs.npmjs.com/staged-publishing/), where it isn't public yet.
4. On npmjs.com, open **Staged Packages**, check the version and files, and select **Approve**. npm asks for your second factor. For the first release through a new trusted publisher, approve it within the same two days.

The workflow stops if the version is already on npm.

## Choose a version

While the SDK is `0.x`, use the middle number for changes that can break a game:

| Change | Example |
| --- | --- |
| A fix, or an addition that breaks nothing | `0.1.0` → `0.1.1` |
| Anything a game may have to change its code for | `0.1.1` → `0.2.0` |

This matches how npm installs updates. A game that asks for `^0.1.0` receives `0.1.1` automatically but never `0.2.0`. Move to `1.0.0` when you are ready to keep the API stable. The workflow accepts only plain versions like these, without endings such as `-beta.1`.

## What you can undo

- **Before you approve a release**, you can reject it on npm. Nothing becomes public, and you can stage the same version again.
- **After it is published**, you can't change it or ever reuse its version number. Fix the problem and publish a higher version.
- **To warn people about a bad version**, run `npm deprecate @mwufi/door@0.1.1 "Use 0.1.2 instead"`. People can still install it, but they see your message. You can remove the message later.
- **To remove a version**, run `npm unpublish @mwufi/door@0.1.1`. npm allows this in the first 72 hours if no other public package depends on the SDK. After that, the package must also have had fewer than 300 downloads in the last week and have only one owner. You can't undo an unpublish, and removing every version blocks new ones for 24 hours. See npm's [unpublish policy](https://docs.npmjs.com/policies/unpublish/).

Assume that anything you publish has been copied, even if you remove it. If a secret is ever published, replace the secret straight away.
