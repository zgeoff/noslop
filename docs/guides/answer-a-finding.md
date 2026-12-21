# Answer a finding

Answer each noslop finding on your GitHub pull request, even a P3. If you fix the code, post your
reply before you push the fix. When noslop can read every finding and accepts every answer, the
`noslop` check passes. Check your repository's merge rules to see whether you can merge once the
check passes. See [finding dispositions](../architecture/finding-dispositions.md).

1. Choose an answer from the finding's **Reply options**. Check the
   [rules for deferring a finding or accepting its risk](../architecture/finding-dispositions.md#replies)
   before choosing either.
2. If you are fixing the code, commit the fix locally. For a finding about the pull request title or
   description, edit it on GitHub.
3. Remove anything private before you post. You cannot take back a reply that someone has read or
   copied.

   Post your answer in the finding's thread. For a finding in the pull request conversation, follow
   the finding's instructions to post a separate comment. To give different answers to findings in
   one comment, follow its instructions for answering them separately.

4. If you committed a fix, push it now. The next review can read both your reply and the fix. See
   [how noslop confirms a fix](../architecture/finding-dispositions.md#fix-checks).
5. Read the `noslop` check on the latest commit after your automation runs. When noslop accepts an
   answer, it removes the finding from the list of open findings. Once noslop confirms fixes for all
   findings in a comment, it strikes through the comment's heading.

## Recover an answer that stays open

Use the reason in the `noslop` check to decide what to do.

- If noslop refuses your answer, correct it in a new reply. When noslop cannot read the reply, use
  the forms shown on the finding.
- If noslop still finds the defect, revise the fix or choose another valid answer.
- If the fix stays unconfirmed, verify that your reply and fix are both on GitHub. If the push
  failed, leave the reply in place and retry the push. If noslop could not judge the fix, address
  the reason in the check before retrying. See
  [when a fix stays unjudged](../architecture/finding-dispositions.md#fix-checks).

  To write the fix verdict and check to GitHub, run the command below from your repository checkout
  with the GitHub App credentials set, or ask whoever runs reviews to run it.

  ```sh
  noslop review --pr <number> --fixes-only --report github
  ```

- If the check is missing or stale after a reply, refresh it with
  `noslop check --pr <number> --repo <owner>/<repo>` and the App credentials. If you replied with a
  fix and the review summary has no verdict, rerun the fix checks first. See
  [how noslop publishes reviews](../architecture/publishing-reviews.md#github-posts-and-retries).
