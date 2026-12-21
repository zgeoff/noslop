# Development

Check your noslop change before pushing. Start with focused tests, then run a smoke test or live
model tests when the change calls for them.

1. Run `bun test` with the paths of the test files you worked on. Follow the targeted checks in
   [AGENTS.md](../../AGENTS.md). Leave the full suite and type-aware lint over the whole tree to CI.
2. If a commit hook fails, inspect the staged diff before you retry. A formatter can restage changes
   before a later check stops the commit.
3. If the hook cannot find its shared config, run `bun install` from the worktree root. If the hook
   cannot find `gitleaks`, make it available on `PATH`. Retry after fixing the reported cause.

## Smoke-test the CLI

1. A review can send code to the model and results to remote reporters. Use a disposable repo with
   code you can share and only local reporters. See [Review trust](../architecture/review-trust.md)
   for the limits on model access.
2. Bun can run preloads and read `.env` files from the repository you review. Run the CLI from that
   repository with the flags below. Use the noslop checkout's absolute path for `<noslop_repo>`.

   ```bash
   bun --config="<noslop_repo>/bunfig.toml" --no-env-file "<noslop_repo>/apps/cli/src/cli.ts" review
   ```

   Expect the review summary on stdout. If Bun cannot resolve a workspace package, run `bun install`
   from the noslop worktree root before you retry.

## Run the live model tests

1. Sign in to `codex` or `claude`. If you need the owner's account or approval, ask the owner to
   complete sign-in.
2. Check that your account has quota. A failed test can still use quota. From the noslop worktree,
   run the tests with the adapter for the CLI you signed in to. Set `RIG_ALLOW_WIDE_RUN` for this
   command because rig blocks these tests by default on an agent host.

   ```bash
   RIG_ALLOW_WIDE_RUN=1 NOSLOP_MODEL_API_ADAPTER=codex bun run test:model-api
   ```

   Expect both tests to pass.

3. If authentication fails, sign in again before you retry. If the account is out of quota, wait for
   the quota to reset. If the model returns a result and an assertion fails, inspect the result
   before spending quota on another run.
