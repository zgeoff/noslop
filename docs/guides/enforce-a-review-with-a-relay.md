# Enforce a review with a relay

Run noslop on each developer's machine and send the result to a relay you host. Use the relay to
post as your GitHub App. Require a CI job that reads the App's findings and fails when any are open.
If you require a review of the current commit, enforce that rule separately.

```mermaid
flowchart LR
    Developer[Developer machine] -->|Review result over HTTPS| Relay[Your relay]
    Relay -->|Verify and post as the App| GitHub[GitHub pull request]
    GitHub -->|Read findings and replies| CI[Required CI job]
```

1. Install a GitHub App on the repository with permission to
   [post pull request reviews](./set-up-a-repo.md#review-pull-requests). Store
   `NOSLOP_GITHUB_APP_ID`, `NOSLOP_GITHUB_APP_PRIVATE_KEY`, and `NOSLOP_GITHUB_APP_INSTALLATION_ID`
   only on the relay.

   Anyone with the relay secret can ask the relay to publish as your App on the allowed
   repositories. Use [verification](../architecture/review-trust.md#verification-before-posting) to
   check the result against GitHub. Verification cannot tell you who ran the review or whether the
   findings are sound.

2. Host an HTTPS endpoint that checks a shared secret and accepts results only for repositories you
   allow. Save the original JSON before posting. Post one result at a time per pull request, even
   across relay workers. On the relay, replace `<saved_result.json>` with the saved result's path.

   ```bash
   noslop post "<saved_result.json>"
   ```

   Keep verification enabled. The command checks the head and the base branch policy before posting.
   Either can change between the check and the post. Return a successful HTTP status only after
   posting succeeds. Look for a `noslop` check run on GitHub. If the result can update the summary,
   look for the summary and any new findings.

3. Add these settings to `review.json` on each branch that pull requests target. Use your App's slug
   and your relay's URL.

   ```json
   {
     "github": { "app": "<app_slug>" },
     "reporters": {
       "webhook": {
         "url": "https://relay.example.com/noslop",
         "secretHeader": "x-relay-secret",
         "secretEnv": "NOSLOP_RELAY_SECRET"
       }
     }
   }
   ```

   Use the same header and secret on the relay. Name the App in the base branch config so noslop can
   read that App's earlier review to [choose what to review next](../architecture/review-scope.md).

   Use a test pull request. Anyone with access to the pull request can read the App's comments as
   soon as GitHub accepts them. GitHub keeps those comments if a later write fails.

4. Model subprocesses inherit `NOSLOP_RELAY_SECRET` and `GH_TOKEN` if you set them. See
   [which variables subprocesses inherit](../architecture/review-trust.md#access-to-the-proposed-code).
   Set `NOSLOP_RELAY_SECRET`. For a private repo, set `GH_TOKEN` with read access and verify that
   Git can fetch from `origin`. Run the review from the clone with the pull request number in place
   of `<number>`.

   ```bash
   noslop review --pr "<number>" --report webhook
   ```

   Expect exit code 0 after delivery. If delivery fails, check the relay before starting another
   review. If the relay received the result, fix the posting error and run `noslop post` again with
   the same saved JSON. noslop skips findings it recognizes and can finish a partial post. If
   verification rejects the old head or policy, run a fresh review. Once GitHub has a newer review,
   you cannot recover the old post's missing findings by posting the old result again. If the relay
   never received the result, fix the connection or secret and run the review again. See
   [what a retry can recover](../architecture/publishing-reviews.md#github-posts-and-retries).

5. Install noslop in a CI job for pull requests. Give the job's token read access to contents, pull
   requests, and issues. Set that token as `GITHUB_TOKEN`. Replace `<number>` with the pull request
   number and `<owner/name>` with the target repository.

   ```bash
   noslop check --read-only --pr "<number>" --repo "<owner/name>"
   ```

   The job lists open findings and fails while any are open. Run it again after the relay posts and
   after replies change. In GitHub Actions, rerun the pull request job if a conversation comment
   triggers a workflow on the default branch. See
   [the GitHub Actions comment event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#issue_comment).
   If a finding stays open after a `fixed` reply, run another review through the relay to
   [confirm the fix](../architecture/finding-dispositions.md#fix-checks).

   The job can pass before the App posts any findings. The App's own `noslop` check run can still
   show the outcome from before the latest reply.

6. Require the CI job in your branch rules after you see it fail on an open finding and pass after a
   valid answer. If you require a review of each head commit, require a separate status that your
   relay sets for the reviewed commit after a successful post. See
   [why the relay owns extra merge rules](../decisions/0009-the-merge-loop.md).
