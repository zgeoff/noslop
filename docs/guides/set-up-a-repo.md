# Set up a repo

Start with a local review to check that noslop and your model CLI work together. You can run the
first review with the built-in policy. To get findings and a check on GitHub, install your own
GitHub App and run noslop from your automation.

## Run your first review

1. Put Bun, Git and a signed-in Codex CLI on your `PATH`. Use the Bun version required by the npm
   package. Install noslop and check that the last command prints its version.

   ```bash
   bun add -g @noslop/cli
   noslop --version
   ```

2. In your clone, check out a branch with committed changes and run `noslop review`. Expect a
   terminal summary with the review depth, any findings and any failed model calls. If noslop cannot
   find the start of the change, pass the base commit with `--base`. If a model call fails, check
   the error, fix the cause and rerun the review. See
   [how noslop picks the local range](../architecture/overview.md).

3. If you need your own policy, add `review.json` at the root of the repo. Run `noslop config` and
   check each value and its source. Fix any config error or missing rules file before you commit. If
   you choose Claude Code as the adapter, sign in to its CLI wherever you run reviews.

4. Merge the policy into each branch that your pull requests will target because noslop reads policy
   from the target branch tip. For a local review, noslop reads policy from the review range’s base
   commit. To try a policy change locally, choose a base commit that includes the change. Use
   `noslop config` to inspect edits in your working tree. See
   [review policy](../architecture/review-trust.md#review-policy).

## Review pull requests

5. Register a GitHub App with its webhook disabled. Give the App read access to Contents and
   Metadata and write access to Pull requests, Issues and Checks.

   Grant Contents write access only if you want noslop to resolve its threads when it confirms
   fixes. With that access, the App can push to the repo. If you grant read access and your merge
   rules require resolved threads, resolve them yourself.

   Anyone who copies the App’s private key can act as the App until you revoke the key.

6. Install the App on the repo. Generate an App private key. If the key leaks, revoke it and replace
   it on the runner.

7. Set these variables on the review runner. Set `NOSLOP_GITHUB_APP_PRIVATE_KEY` to the contents of
   the private key.

   - `NOSLOP_GITHUB_APP_ID`
   - `NOSLOP_GITHUB_APP_INSTALLATION_ID`
   - `NOSLOP_GITHUB_APP_PRIVATE_KEY`

   Give the runner a clone with the target repo as `origin`. Make sure the runner can fetch from
   `origin`. Install noslop and sign in to the model CLI on the runner.

   GitHub may notify readers as soon as the App posts. You cannot recall a notification by deleting
   the comment. Use a trusted runner and an empty Bun config outside the repo so preloads in the
   repo’s Bun config cannot read the App key. Keep the saved result private because it contains
   review details.

8. Choose a fresh output path outside the clone. From the clone, review a test pull request against
   the branch you plan to protect.

   ```bash
   bun --config="<bun_config_path>" "$(command -v noslop)" review \
     --pr "<pull_request_number>" --repo "<owner/repo>" --report github --json > "<result_path>"
   ```

   Look for a summary comment and any findings from the App. Verify that the pull request’s head
   commit has a `noslop` check.

   If posting stops partway through, fix the reported error. Run `noslop post "<result_path>"` with
   the same trusted Bun config and App credentials to finish from the saved result. Run the review
   again with `--full` if you have no complete result, the head or policy has changed, or a newer
   review has posted. See
   [how retries pick up earlier writes](../architecture/publishing-reviews.md#github-posts-and-retries).

9. Run the review command from your automation when a pull request opens and on each push. On later
   runs, noslop can skip patches that match the last clean review. See
   [what the next review covers](../architecture/review-scope.md#the-next-review).

10. After a reply to a finding, wait until noslop has posted a review for the current head. Then run
    `noslop check --pr "<pull_request_number>" --repo "<owner/repo>"` with the same trusted Bun
    config and App credentials. The check can pass before a review posts because `noslop check`
    reads findings from GitHub. Rely on a review to confirm a fix. See
    [how replies affect the check](../architecture/finding-dispositions.md).

    You may be unable to merge when the check is required and the runner stops or the App loses
    access.

11. Make the `noslop` check required after you see it fail on an open finding and pass after a valid
    answer. If the check stops updating, restore the runner or App access and rerun the failed job
    for the current head.
