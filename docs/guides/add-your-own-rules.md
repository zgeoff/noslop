# Add your own rules

Write the rules you want noslop to check in Markdown and list the files in `review.json`. You can
keep rules in one repo or share them through a config repo. Check edits with `noslop config`. Merge
the repo's config and rules files into the branch your pull requests target before testing the rules
in a review.

## Add rules to your repo

1. Write `rules.md` or use an existing Markdown style guide. Give each section a level-2 or level-3
   heading and write rules a reviewer can quote.

   ```markdown
   ## Error handling

   Log a failed export with its job ID before you retry it.
   ```

2. Add `rules` to the `review.json` at the repo root. Keep your other settings.

   ```json
   {
     "rules": "./rules.md"
   }
   ```

   List multiple paths in an array. If a rule applies only to certain changes, add it as a
   `references` entry with path globs. To load `nix.md` beside `rules.md` when a change touches a
   Nix file, use `{ "path": "./rules.md", "references": { "nix.md": ["**/*.nix"] } }` as a rules
   entry. See [how noslop merges inherited rules](../decisions/0010-the-reviewer-config.md).

## Share rules across repos

1. Put this `review.json` in the shared repo. Add `common.md` beside it before you publish.

   ```json
   {
     "rules": ["./common.md", "repo:docs/testing.md"]
   }
   ```

   Keep common rules in `common.md`. Put repo-specific testing rules in `docs/testing.md` in each
   reviewed repo that needs them. You can use the shared config without that file.

   When you publish to the shared repo's default branch, you can affect reviews in every repo that
   extends the shared config without a pin. If the shared repo is public, anyone can keep a copy of
   the rules you publish there. Merge the shared files into the shared repo's default branch. If you
   publish a bad change, revert it on the default branch or pin an affected repo to a known good
   commit.

2. Add `extends` to each reviewed repo's `review.json`. You can keep the repo's own rules in the
   same file.

   ```json
   {
     "extends": "github:<owner>/<config_repo>",
     "rules": ["./rules.md"]
   }
   ```

   Noslop reads the shared `review.json` from the default branch. Append `@<commit>` to use a fixed
   version.

3. For a private shared repo, give the GitHub App installation read access to its contents. Set
   `NOSLOP_GITHUB_APP_ID`, `NOSLOP_GITHUB_APP_PRIVATE_KEY` and `NOSLOP_GITHUB_APP_INSTALLATION_ID`
   where you run noslop. If you run without the App, set `GH_TOKEN` to a token that can read the
   repo. Noslop uses the App when configured. If the read fails, check that the installation or
   token you use can read the shared repo, then rerun the config check. See
   [how noslop passes credentials to subprocesses](../architecture/review-trust.md).

## Check the rules and use them in a review

1. Run `noslop config` from inside the reviewed repo. Check `chain:` for the shared config, if you
   use one, and the `rules` line for the paths and labels you expect. If noslop stops on a missing
   rules file, restore the file or correct the path. If noslop reports a missing `repo:` file or
   reference you meant to use, add it and rerun the check.

2. Put `review.json` and its required rules files in the same change. If you merge the config
   without a required file, noslop can stop on a later review. Restore the missing file or revert
   the config change on the target branch, then rerun the review.

   Merge the change into the branch you want the rules to apply to. `noslop config` reads
   uncommitted edits. When noslop reviews a pull request, it reads policy from the target branch
   tip. When it reviews a local commit range, it reads policy from the range's base commit. See
   [why reviews read policy from the base](../architecture/review-trust.md#review-policy).

3. Use a test pull request that breaks one rule. Run a full review to recheck a change you reviewed
   before. If you post the test review to GitHub, readers can keep copies of its findings. To check
   from the CLI without posting, run this command.

   ```sh
   noslop review --pr <number> --full --json --report json
   ```

   Look for `rules.md: Error handling` in the finding's `rule` field. If your review setup posts the
   finding to GitHub, look in **Details** for the same citation. If you see no finding, check for
   failed calls and [what the review covered](../architecture/review-scope.md). If posting stops
   part way, see
   [how to retry with the saved result](../architecture/publishing-reviews.md#posting-a-saved-result).
