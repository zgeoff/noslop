# 0016: The stack

- Date: 2026-10-17
- Updated: 2026-11-17
- Decided by: the owner
- Status: decided

## Decision

noslop runs on Bun and uses `bun test`, MSW, and Faker for tests. Use ts-pattern to branch on
variants unless there is a concrete reason to use `switch`. Reserve Kysely and `bun:sqlite` for the
findings store.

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

- In October 2026, LogTape stayed silent until configured, so hosts controlled logging.
- In October 2026, oxc-parser produced a full TypeScript syntax tree without a native build step.
- Tests can replace process spawning by swapping out one runner.
- In October 2026, GitHub’s SDK handled App authentication, token refresh and webhook signatures,
  and supplied a typed client and route types.
- Tests can use an in-memory GitHub API and reach local webhook receivers over loopback. In November
  2026, the web interceptor caught Bun’s native `fetch` requests, which bypassed the Node socket
  interceptor.
- tsdown bundles declarations on TypeScript 7. In October 2026, Bun's bundler emitted only
  JavaScript, and TypeScript 7 lacked a JavaScript API for declaration bundlers.

## Rejected alternatives

| Option                         | Why it lost                                                                                                                |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Pino for logging               | Pino suits long-running services. In October 2026, it emitted logs by default.                                             |
| Execa for launching other CLIs | In October 2026, Execa added startup cost and a second way to spawn processes.                                             |
| Citty for the CLI              | In October 2026, Citty had gone months without a release. Gunshi covered its features.                                     |
| TypeScript 6 for declarations  | Older bundlers use the TypeScript 6 JavaScript API. Declaration bundling would run one major version behind type checking. |
