# 0011: Model adapters

- Date: 2026-10-17
- Decided by: the owner
- Status: decided

## Decision

noslop runs Codex and Claude through read-only adapters. Each adapter enforces its own restrictions.
A model CLI must never write to the repository, run tests or access production over the network.

On success, adapters return JSON that conforms to the supplied schema. Each adapter maps noslop's
three review depths to its CLI's effort levels.

The Codex adapter appends its own instructions to the user's instructions. The Claude adapter skips
user instructions to avoid loading hooks and plugins on every call.

[Review trust](../architecture/review-trust.md#access-to-the-proposed-code) describes how the
adapters access the proposed code.

noslop uses trusted publishing to release one versioned npm package, `@noslop/cli`, under the
`@noslop` organization. The package bundles the `noslop` command and noslop's internal packages. The
command runs on Bun and returns JSON.

During a review, noslop writes only to the review's temporary workspace. It removes the workspace
when the review succeeds or fails. Unattended reviews, including CI and scheduled runs, authenticate
to the model CLI with API keys.

## Why

- noslop controls routing, depth and blocking across models. Reviewers can switch providers during
  an outage without changing those rules.
- Callers can pin a CLI version, read its JSON output and upgrade on their own schedule.
- One bundle keeps every part of noslop on the same version and keeps the workspace packages
  internal.
- Trusted publishing keeps npm tokens out of the repository.
- Subscription logins belong to individual users and are for interactive use. If a login expires
  during an unattended job, nobody is there to sign in again.

## Rejected alternatives

| Option                                         | Why not                                                                                                    |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Call one model CLI directly.                   | An outage at that provider stops every review.                                                             |
| Check at runtime that an adapter is read-only. | noslop ships the adapters and can set the restrictions in each one.                                        |
| Publish each workspace package separately.     | Each internal boundary becomes a versioned public API, and each package needs a separate TypeScript build. |
