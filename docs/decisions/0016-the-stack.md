# 0016: The stack

- Date: 2026-10-17
- Updated: 2026-12-23
- Decided by: the owner
- Status: decided

## Decision

noslop runs on Bun and uses `bun test`, MSW, and Faker for tests. Use ts-pattern to branch on
variants unless there is a concrete reason to use `switch`. Reserve Kysely and `bun:sqlite` for the
findings store.

| Use                       | Choice                                               |
| ------------------------- | ---------------------------------------------------- |
| CLI                       | Gunshi                                               |
| Schemas and validation    | Zod                                                  |
| Branching on variants     | ts-pattern                                           |
| Logging                   | LogTape                                              |
| TypeScript parsing        | oxc-parser                                           |
| Findings store            | Kysely on `bun:sqlite`                               |
| GitHub API                | `@octokit/app` and `@octokit/core`                   |
| GitHub API in tests       | MSW with the fake GitHub of `@zgeoff/testing/github` |
| Launching other CLIs      | One injected runner using Bun's process API          |
| Package type declarations | tsdown on TypeScript 7                               |

## Why

- LogTape stays silent until the host configures it, so people who install noslop control its logs.
- oxc-parser produces a full TypeScript syntax tree without a native build step.
- Tests can replace process spawning by swapping out one runner.
- GitHub's SDK handles App authentication and token refresh. It includes a typed client and route
  types.
- Tests can use an in-memory GitHub API and reach local webhook receivers over loopback.
- tsdown bundles declarations on TypeScript 7. In October 2026, Bun's bundler emitted only
  JavaScript, and TypeScript 7 lacked a JavaScript API for declaration bundlers.

## Rejected alternatives

| Option                         | Why it lost                                                                                                                |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Pino for logging               | Pino suits long-running services. In October 2026, it emitted logs by default.                                             |
| Execa for launching other CLIs | Execa adds startup cost and a second way to spawn processes.                                                               |
| Citty for the CLI              | In October 2026, Citty had gone months without a release. Gunshi covered its features.                                     |
| TypeScript 6 for declarations  | Older bundlers use the TypeScript 6 JavaScript API. Declaration bundling would run one major version behind type checking. |

Follow [a Git change through review](../architecture/overview.md).

## Changes

- 2026-12-23: Test GitHub calls against the fake GitHub of `@zgeoff/testing/github`, in place of
  `@msw/data`, so one shared fake follows GitHub's behaviour for every repo. Drop `@octokit/types`,
  which only the old fake used.
