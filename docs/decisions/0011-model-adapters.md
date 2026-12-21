# 0011: Model adapters

- Date: 2026-10-17
- Updated: 2026-11-17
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

During a review, noslop writes only to its temporary workspace outside `/tmp`. It removes the
workspace when the review succeeds or fails. For unattended reviews, including CI and scheduled
runs, noslop authenticates to the model CLI with API keys.

## Why

- noslop controls routing, depth and blocking across models. Reviewers can switch providers during
  an outage without changing those rules.
- Subscription logins belong to individual users and are for interactive use. If a login expires
  during an unattended job, nobody is there to sign in again.

## Rejected alternatives

| Option                                         | Why not                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------- |
| Call one model CLI directly.                   | An outage at that provider stops every review.                      |
| Check at runtime that an adapter is read-only. | noslop ships the adapters and can set the restrictions in each one. |
