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

People answering GitHub comments see the finding first. The reporter puts the finding ID, lens,
criterion, rule and reply instructions in collapsed details and omits agent prompts and suggestion
blocks. The summary derives its risk level from finding severities and omits a model-written risk
sentence. When a review confirms a fix, the reporter edits the original comment.

See [Publishing reviews](../architecture/publishing-reviews.md) for how reporters run.

## Why

- A single result schema keeps all destinations in agreement.
- A new adapter adds a destination without changing the review.
- Collapsing the review details makes each finding easier to read.
- A risk level based on severities agrees with the findings. A model-written sentence can contradict
  them.
- Editing the original comment keeps the discussion and the confirmed fix in one thread.
- Other tools can keep using the same queries on a pinned CLI version when the store's tables
  change.

## Rejected alternatives

| Option                                                   | Why not                                                   |
| -------------------------------------------------------- | --------------------------------------------------------- |
| Hard-code outputs in the CLI.                            | Each new destination would require a CLI change.          |
| Let other tools query the store's tables directly.       | A change to the table schema would break those tools.     |
| Add agent prompts and suggestion blocks to each comment. | The extra material would make the finding harder to spot. |
