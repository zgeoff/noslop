# 0015: Reporters and disposition sources

- Date: 2026-10-17
- Updated: 2026-10-18
- Decided by: the owner
- Status: decided

## Decision

noslop produces one result per review. It sends that result through a common interface to each
reporter the user configures. With no configuration, only the CLI's JSON reporter runs. Reporters
that send results to outside systems are adapters.

Disposition sources return responses to noslop. GitHub is both a reporter and a disposition source.
Each new review host needs a reporter and a disposition source. The findings store records
dispositions from any source. Other tools read the store through JSON queries on a pinned CLI
version.

See [Publishing reviews](../architecture/publishing-reviews.md) for how reporters run.

## Why

- A single result schema keeps all destinations in agreement.
- A new adapter adds a destination without changing the review.
- Other tools can keep using the same queries on a pinned CLI version when the store's tables
  change.

## Rejected alternatives

| Option                                             | Why not                                               |
| -------------------------------------------------- | ----------------------------------------------------- |
| Hard-code outputs in the CLI.                      | Each new destination would require a CLI change.      |
| Let other tools query the store's tables directly. | A change to the table schema would break those tools. |
