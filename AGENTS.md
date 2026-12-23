# Agent Guidelines

noslop reviews pull requests that coding agents write. Find the decision records in
`docs/decisions/` and the description of the code as built in `docs/architecture/`.

## Vision

Aim every design, build and review decision at these goals:

- noslop is an AI code review that anyone can run on their own repo, with their own rules.
- noslop aims for an effective, usable review, even when a more powerful one is possible.
- Findings are rarely wrong, even when that means fewer of them.
- A review is pleasant for a person to read and easy for an agent to act on.
- noslop is cheap and fast to experiment with and tune.

## Required reading

The rules a task needs are not repeated here. Load the skill for the work before starting it, from
your agent's own install.

| Skill           | Load before                                                                        |
| --------------- | ---------------------------------------------------------------------------------- |
| `docs-writing`  | writing or editing any committed prose: `docs/`, READMEs, this file                |
| `code-style`    | writing, reviewing, or renaming any TypeScript — the shared function-verb taxonomy |
| `testing`       | designing, writing, or reviewing tests                                             |
| `skill-writing` | writing or editing a skill under `.agents/skills/`                                 |
| `cold-read`     | checking a skill you wrote or changed, before its PR                               |
| `deslop`        | editing the prose of a skill you wrote or changed, before its PR                   |

When you write or edit a skill:

1. Load the `skill-writing`, `cold-read` and `deslop` skills from your agent's own install. This
   repo keeps no copy of them.
2. Do every step in the "Check it" section of the `skill-writing` skill.
3. Fill in the `## Checks` section of the repo's PR template as step 4 of "Check it" says. Add no
   `##` heading of your own, because the PR-body check fails on a heading the template doesn't have.

## Operations

- Every change reaches `main` through a pull request, and the pull request merges only once CI
  passes. Work on a branch, push the branch, and open a pull request with the repo's template.
- Use [Conventional Commits](https://www.conventionalcommits.org/) for all commit messages, with a
  lowercase header of at most 72 characters.
- Commit subjects use the imperative mood ("add X", never "added X" or a bare noun phrase).

## Repo structure

noslop is one Bun workspace. Every package takes the name `@noslop/<folder>` and is consumed as
source through an `exports` map that points at `src/index.ts`.

```text
apps/              deployables
  cli/             @noslop/cli, the bin `noslop`; composition root for a review
modules/           config, static-stage, routing, lenses, review, findings, eval
adapters/          one outside system each: codex, claude, github, sqlite, webhook, filesystem,
                   process
libs/              shared code that belongs to no domain: contract, runner
docs/
  architecture/    what is built, by area, with an overview
  guides/          the steps a user takes, one task each
  runbooks/        contributor and maintainer procedures: development, the eval, releasing
  reference/       generated reference: the JSON Schema of review.json
  decisions/       numbered decision records
  design/          a design for work not yet built; only the owner opens a design
scripts/           the CLI package build and pack, the config schema writer, the first publish
                   and the repo's check scripts
```

`bun run schema:config` writes `docs/reference/review.schema.json` from the config schema, and a
contract test fails while the committed file differs.

## Packages

Dependencies:

- Every external version lives once, in the root `workspaces.catalog`. A package writes `"catalog:"`
  for an external dependency and `"workspace:*"` for an internal one.
- The root `package.json` declares only tooling.
- Pin exact versions, with no `^` or `~` ranges.

Boundaries:

- `turbo boundaries` checks each dependency against the tags in the root `turbo.json`.
- A lib depends only on libs.
- A module never imports an adapter and never forms a cycle with another module. The app constructs
  each adapter and passes it to the module that uses it.
- The core packages hold no project names, paths, stack patterns or taste rules. Those live in each
  user's config.

## Stack

Build on the libraries in [0016](docs/decisions/0016-the-stack.md). A library outside that list is a
choice for the owner.

## Working here

- Bring each architecture, framework, library or technology choice, each naming choice and each
  review rule to the owner, with its options, a recommendation and the trade-off. Write a decision
  record only for what the owner agreed. Close questions that evidence or an existing decision
  settles, and set configurable defaults for tuning values without asking.
- Edit a changed decision in place: the record keeps its number, its header gains an `Updated` date,
  and a `## Changes` list at its end gives each change's date and a one-line summary. Write a new
  record only for a new decision.
- When a part of a design under `docs/design/` lands, move that part to `docs/architecture/` in the
  same change, rewritten to describe the code.
- Write commit messages with no attribution lines: no co-author trailers and no generator notes.
- Keep a plan for work about to be built outside `docs/`.

## Public repo

The repo is public, and everything pushed to it stays public. Keep your own environment out of it,
so your setup never leaks through your work.

- Leave out home directory paths, host names, private network names, cloud details, and the names of
  the tools and agents you work with.
- Leave out any one user's rules, repos and evidence. noslop ships no rule set, under
  [0001](docs/decisions/0001-scope-and-your-own-rules.md).
- Explain each choice by what noslop needs, so the reason stays true when other products change.

Before you commit, grep the diff for `sk-ant`, `GOCSPX`, `AGE-SECRET-KEY`, `ops_`, `/home/` and
`.ts.net`.

## Toolchain

- Bun is pinned in `.bun-version`. `bun run format` fixes formatting.
- `bun run check` is CI's run, not a local step. It runs the audit, dead code, the format check, the
  type-aware lint, typecheck, boundaries, the docs checks, the tests and the package-types check
  over the whole repo. Leave it and the whole test suite to CI: on a small host they are slow and
  can time out tests your change didn't break.
- Rerun the test files you're working on by naming them. The pre-push hook runs the related tests of
  the files you push, so don't run `bun run test:related` by hand first. Leave folders, lanes and
  whole suites to CI.
- Run `bun run lint` and `bun run typecheck` over the whole repo before a push when you want to.
  Both are fast enough on a small host.
- Leave `bun run lint:full`, the type-aware lint, to CI. It can run out of memory on a small host.
- CI runs the shared checks of zgeoff/tools on each pull request and each push to `main`. They run
  the audit and the docs checks, then each script that `.github/ci.yml` lists. When you change that
  list, change `bun run check` in the same commit.
- `lint:full` adds the type-aware rules and a type check, and fails on an unused disable directive.
  With `TSRS_FAST=1` set, oxlint runs the type-aware rules through `tsrs-lint`, which ships in the
  `tsrs` package. `lint:full` runs in CI, never in a git hook.
- `typecheck` runs `tsrs --fast` once over the whole repo, from the root `tsconfig.json`. In that
  one pass, a global that one package declares reaches every package. `lint:full` checks each file
  under the nearest `tsconfig.json`, so it catches a use of another package's global.
- lefthook runs oxlint, oxfmt, format-codemod and gitleaks before a commit, and commitlint on the
  message. Before a push it runs boundaries, the docs checks and the package-types check, then the
  shared pre-push baseline: the format check and typecheck over the whole tree, and the type-aware
  lint, dead-code check and related tests over what the branch changes.
