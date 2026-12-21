# 0001: What noslop reviews and who sets the rules

- Date: 2026-10-17
- Updated: 2026-11-17
- Decided by: the owner
- Status: decided

## Decision

noslop is built to review changes from coding agents. It reviews pull requests and local commit
ranges from any author, with or without config.

Users supply project names, project-specific paths and stack patterns, and their own taste rules.
They can share config across repositories and override common paths, stack patterns and risk classes
from the [review defaults](0010-the-reviewer-config.md). noslop ships without a rule pack. When
users supply no rules, noslop reports only defects as findings. A design review can still suggest
simpler approaches.

Callers choose when and where to run reviews. With a model API key, they can
[run reviews unattended in CI or on a scheduled runner](0011-model-adapters.md). noslop
[validates review results](../architecture/review-trust.md). Organisations manage transport,
identity and hosting, and set policy, including whether to block a merge.

## Why

- Codebase owners know which rules fit their code. Coding agents follow written rules well and can
  use the same rules that noslop enforces.
- Anyone can use the same core. Developers can test it without project-specific config.
- Developers can try a review without setting up config.
- Every organisation gets the same checks on its review results, however it runs noslop.

## Rejected alternatives

| Option                                                                | Why not                                                                                             |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Ship a rule pack for each stack.                                      | Each pack would impose one owner’s taste, and noslop would have to pick a pack for each repository. |
| Build the reviewer inside one fleet’s operations repository.          | The reviewer would inherit that repository’s structure and lose independent versioning.             |
| Require developers to start reviews and limit CI to checking results. | CI would need neither model calls nor credentials. This would rule out unattended reviews.          |
