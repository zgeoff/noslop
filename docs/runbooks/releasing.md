# Releasing

release-please and the `Main` workflow release `@noslop/cli` to npm. The workflow's release job
calls the shared release-please workflow of `zgeoff/tools` at the repo's sync tag, with its merge
input on. release-please opens a release pull request after a releasable commit lands on `main`, and
the release job, with the repo's release App set, merges it once every check on its head passes. In
the common case, that merge starts a run that tags the release and publishes the CLI with npm
provenance once every test job passes. The shared release job tags a merged release pull request
only when its merge commit is the tested commit or an ancestor of it, and the publish job publishes
a version only when its tag points at the commit the run tested.
[Recover a release blocked by a workflow change](#recover-a-release-blocked-by-a-workflow-change)
covers a tag that GitHub refuses. This runbook covers only the steps the workflow leaves to a
maintainer: the one-time setup before the first automated release, merging a release pull request
that the release job left open, and the recoveries a failed release needs.
[The CLI](../architecture/output/cli.md) covers what the published package holds.

## One-time setup

npm sets up trusted publishing only for a package that exists on the registry, so the first version
goes out from a maintainer's machine, and CI publishes every later one.

1. Sign in to npm as an account that can publish under the `@noslop` scope:

   ```bash
   npm login
   npm whoami
   ```

   Expect `npm whoami` to print your npm username.

2. From the repo root, on an up-to-date `main`, run the first publish:

   ```bash
   bash scripts/first-publish.sh
   ```

   Expect `published @noslop/cli@<version>`, followed by the remaining setup steps. The script stops
   with `not logged in to npm; run: npm login` when you skipped step 1, and with
   `@noslop/cli already exists on npm; releases go through CI, not this script` when the package is
   on npm.

3. Open `https://www.npmjs.com/package/@noslop/cli/access` and add a trusted publisher for GitHub
   Actions with these fields:

   ```text
   organization or user: zgeoff
   repository:           noslop
   workflow filename:    main.yml
   environment:          release
   ```

   Expect the publisher listed on the access page.

4. In the repo's Settings, under Actions and then General, check "Allow GitHub Actions to create and
   approve pull requests". release-please needs it to open the release pull request.
5. Push or merge the next commit to `main`. Expect the `Main` workflow's release job to run.

## Merge a release pull request

The release job leaves a release pull request open when one of its checks fails or GitHub reports it
unmergeable, and the next push to `main` whose run passes its tests tries the merge again. With no
release App, the job never merges it. To release such a pull request, merge it yourself:

1. Find the open pull request from the `release-please--branches--main--components--@noslop/cli`
   branch. Its title holds the next version, and its changes bump the version and update the
   changelog. The release job adds a commit that syncs the lockfile and the formatting when the bump
   needs one.
2. Check that the pull request passes the checks. When the `RELEASE_APP_ID` repo variable and the
   `RELEASE_APP_PRIVATE_KEY` secret are set, the pull request runs its checks like any other.
   Without them, release-please opens it with the workflow's own token, which starts no workflow, so
   it shows no checks: close the pull request and reopen it. Expect its checks to start.
3. Merge the pull request.
4. Expect a new `Main` workflow run. Its `pack` job builds the CLI with no credentials and uploads
   the tarball. Once its test jobs pass, its `release` job tags `@noslop/cli@<version>`, and its
   `publish` job checks the tarball's SHA-256 and publishes that version. That job installs nothing
   and runs no package script while it can publish. The log of its publish step ends with
   `+ @noslop/cli@<version>`.
5. Check the registry:

   ```bash
   npm view @noslop/cli version
   ```

   Expect the version you released.

The tag points at the release pull request's merge commit, and only the `Main` run of that commit
publishes the version, so npm provenance records the commit the package holds. A run whose tests
failed or were cancelled releases nothing. When the run of the merge commit released nothing, a
later run that passes tags the release and publishes nothing, with a warning in its `publish` job.
Rerun the `Main` run of the merge commit to publish the version.

## Recover a release blocked by a workflow change

The release App's token has no Workflows permission, so GitHub refuses it a tag on a merge commit
that a change to `.github/workflows/` has left behind the head of `main`. release-please then fails
to tag, with a permission error such as `Resource not accessible by integration`. It fails on every
later run until you tag the release with your own token, which holds the workflow scope:

1. Read the merge commit of the release pull request:

   ```bash
   gh pr view <pr number> --repo zgeoff/noslop --json mergeCommit --jq .mergeCommit.oid
   ```

2. Create the release at that commit, with the version's section of `CHANGELOG.md` as its notes:

   ```bash
   gh release create '@noslop/cli@<version>' --repo zgeoff/noslop --target <merge commit> --title '@noslop/cli@<version>' --notes-file <notes file>
   ```

3. Mark the pull request tagged, so release-please stops retrying it:

   ```bash
   gh pr edit <pr number> --repo zgeoff/noslop --remove-label 'autorelease: pending' --add-label 'autorelease: tagged'
   ```

4. Tagging by hand starts no run, so publish the tagged version with the steps in
   [Republish a release that failed to publish](#republish-a-release-that-failed-to-publish).

## Republish a release that failed to publish

Each `Main` run publishes only the version in its own tarball, and only when npm lacks it. A release
can tag and then fail to publish, such as on an npm outage. Pick the steps by what npm holds now:

- **npm holds no newer version.** Rerun the `Main` run of the commit that the release's tag points
  at. Its `publish` job publishes the version, or prints
  `skipping @noslop/cli@<version>: already published` when npm already holds it. Then watch the run:

  ```bash
  gh run watch --repo zgeoff/noslop
  ```

- **npm holds a newer version.** A rerun fails, because npm refuses a version older than `latest`
  without a dist-tag. Download the tarball from the failed run's `cli-tarball` artifact, and publish
  it from your machine under a dist-tag that names its version, so `latest` stays where it is:

  ```bash
  gh run download <run id> --repo zgeoff/noslop --name cli-tarball
  npm publish <tarball> --tag v<version> --access public
  ```

Then run `npm view @noslop/cli versions --json`, and expect the list to hold the version.
