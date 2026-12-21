# Development

noslop is one Bun workspace, and `bun run check` runs every check CI runs. See
[0014](../decisions/0014-the-code-layout.md) for the layout of the workspace and
[0016](../decisions/0016-the-stack.md) for the libraries it builds on.

## Set up a clone

1. Install Bun at the version in `.bun-version`, and check it:

   ```bash
   bun --version
   ```

   Expect the version `.bun-version` holds.

2. Install the dependencies from the repo root:

   ```bash
   bun install
   ```

   Bun installs the exact versions in `bun.lock`, and the `prepare` script installs the git hooks.
   The install settings, such as the isolated linker and the minimum release age a new dependency
   must reach, live in the root `bunfig.toml`.

3. Install `gitleaks` on your `PATH`. The pre-commit hook runs it, and a commit fails without it.

## Run the checks

CI runs every check on each pull request, and `bun run check` runs the ones the repo's scripts
cover. To run them all on a machine with the memory for it, set `CHEX_ALLOW_CI_ONLY=1`, because
`lint` and `typecheck` refuse a whole-repo run outside CI:

```bash
CHEX_ALLOW_CI_ONLY=1 bun run check
```

Expect each script to pass in turn: audit, dead code, the format check, the type-aware lint,
typecheck, the dependency boundaries, the docs checks, the tests and the package-types check. CI
runs the same checks on each pull request and each push to `main`. The shared checks of zgeoff/tools
run the audit and the docs checks, and the scripts that `.github/ci.yml` lists run the rest. When
you change that list, change the `check` script in `package.json` in the same pull request.
`bun run format` fixes what the format check reports.

Run one package's tests, or one file, with a path:

```bash
bun test ./modules/config
```

The test preload in `bunfig.toml` registers the extra matchers and starts the stand-in GitHub API,
so the tests reach no real GitHub. Follow the `testing` skill when you write tests.

Start each test's temp folder name with `readRunFolderPrefix('')` from `@zgeoff/testing/fs`, which
returns a prefix made of the test process's PID and PID namespace. Before each push, the pre-push
hook runs `bun adapters/process/src/run-temp-sweep.ts`, which removes each such folder of the same
namespace whose process no longer runs, so a killed run leaves nothing behind for the next one. On a
system with no PID namespace, such as macOS, the sweep removes nothing.

## The git hooks

lefthook runs the hooks that `bun install` installed.

- Before a commit, it fixes the staged files with oxlint and oxfmt, runs format-codemod on staged
  TypeScript, and scans the staged diff with gitleaks.
- On the commit message, it runs commitlint.
- Before a push, it runs the dependency boundaries, the docs checks and the package-types check,
  then the format check over the whole tree, then typecheck of the packages the branch changes and
  their dependents, then type-aware lint, the dead-code check and the related tests over what the
  branch changes.

The type-aware lint over the whole tree and the whole test suite run only in `bun run check` and CI,
so a push that passes the hooks can still fail CI.

## Run the CLI from source

The workspace runs the CLI from its source, with no build. To review another repo with your working
copy of noslop, run it from inside that repo:

```bash
cd <other_repo>
bun --config=<noslop_repo>/bunfig.toml <noslop_repo>/apps/cli/src/cli.ts review
```

Expect the same summary an installed `noslop review` prints.

Keep the `--config` flag. Bun reads `bunfig.toml` from the working directory, so without the flag it
loads the other repo's Bun config, and any preload in it runs inside the CLI's process. The flag
makes Bun read noslop's own config instead. See
[The App's keys](../architecture/output/github-app.md#the-apps-keys) for how the CLI keeps the App's
keys from the reviewed repo's code.

Add `--verbose` to see the debug log on stderr. Every other flag is in `noslop <command> --help`.

## Run the model-api lane

Write a flow that crosses several packages in one process as a unit test beside the module that
wires them; every test run runs it. The relay flow in the CLI's `run-cli.test.ts` sends a review
from a developer's context through a local relay, which verifies and posts it, against the stand-in
GitHub API and a stub model.

Write a journey that calls a live model as a `.model-api.test.ts` file beside the code it drives. It
belongs to the model-api lane, which the default run leaves out. The review journeys sit beside the
CLI's review command. Each one builds a small repo with a seeded defect, runs a real review on it
with a real model CLI, and checks that the findings land at anchors in the diff: one seeds a dropped
rollback and an injection sink, and one seeds a test that inserts a row outside a seed.

1. Sign in to the model CLI you will use, `codex` or `claude`.
2. Run the model-api lane with that adapter:

   ```bash
   NOSLOP_MODEL_API_ADAPTER=codex bun run test:model-api
   ```

   Expect `2 pass` and `0 fail`. Each review calls the model, so each can run for up to 100 s, and
   both use that account's quota. Without the variable, the lane fails.

CI does not run this lane.

## Build the npm package

`bun run build:cli` bundles the CLI and every workspace package it imports into `apps/cli/dist`,
with a manifest that holds no workspace dependency, and prints
`built @noslop/cli@<version> in apps/cli/dist`. Use it to check the package that a release
publishes. See [The CLI](../architecture/output/cli.md) for what the bundle holds.

`bun run check:package-types` builds and packs the package, installs the tarball in 2 scratch
projects, and runs tsc on a file that imports each library subpath. One project has no zod of its
own. The other depends on a zod one patch newer than the catalog's, copied from the installed zod,
and assigns the package's schema to its own `z.ZodType`. It prints
`package types: a project that imports the tarball's subpaths type-checks, with no zod of its own and with a newer zod`,
or the failed step's exit code and output. The install fetches the package's dependencies from npm,
so the check runs before a push, and the unit tests leave it out.
