# 0016: The stack

- Date: 2026-10-17
- Updated: 2026-11-17
- Decided by: the owner
- Status: decided

## Decision

noslop runs on Bun and uses `bun test`, MSW, and Faker for tests. Use `switch` to branch on variants
only when there is a concrete reason to depart from ts-pattern. Reserve Kysely and `bun:sqlite` for
the findings store.

| Use                       | Choice                                                |
| ------------------------- | ----------------------------------------------------- |
| CLI                       | Gunshi                                                |
| Schemas and validation    | Zod                                                   |
| Branching on variants     | ts-pattern                                            |
| Logging                   | LogTape                                               |
| TypeScript parsing        | oxc-parser                                            |
| Findings store            | Kysely on `bun:sqlite`                                |
| GitHub API                | `@octokit/app`, `@octokit/core`, and `@octokit/types` |
| GitHub API in tests       | MSW with `@msw/data` and `@mswjs/interceptors`        |
| Launching other CLIs      | One injected runner using Bun's process API           |
| Package type declarations | tsdown on TypeScript 7                                |

## Why

- LogTape stays silent until the host configures it, so people who install noslop control its logs.
- oxc-parser produces a full TypeScript syntax tree without a native build step.
- Tests can replace process spawning by swapping out one runner.
- GitHub's SDK handles App authentication and token refresh and includes a typed client and route
  types.
- Tests can use an in-memory GitHub API and reach local webhook receivers over loopback.
- tsdown bundles declarations on TypeScript 7. In October 2026, Bun's bundler emitted only
  JavaScript, and TypeScript 7 lacked a JavaScript API for declaration bundlers.

## Rejected alternatives

| Option                         | Why it lost                                                                                    |
| ------------------------------ | ---------------------------------------------------------------------------------------------- |
| Pino for logging               | It suits a long-running service and emits logs by default (October 2026).                      |
| Execa for launching other CLIs | It adds startup cost and a second way to spawn processes.                                      |
| Citty for the CLI              | In October 2026, Citty had gone months without a release. Gunshi covered its features.         |
| TypeScript 6 for declarations  | Older bundlers use its JavaScript API. The build would lag type checking by one major version. |
