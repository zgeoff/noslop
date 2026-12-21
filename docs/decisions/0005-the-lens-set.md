# 0005: The lens set

- Date: 2026-10-17
- Updated: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

noslop uses 13 lenses, one per review concern. It selects a lens when the change touches its concern
and gives it the relevant part of the diff. The naming, shape and comments lens reviews code
comments alongside the code. It reports every new suppression of a lint rule against casts and every
`any` value that reaches typed code. It also checks new one-off scripts that stay in the project
after use.

The separate design lens runs only on the first review of a pull request, after noslop merges the
other lenses’ findings. It takes the task from the pull request body alone. It uses the findings and
the whole diff to judge whether a better approach meets that task. The other lenses read the linked
issue when the pull request closes one.

## Why

- Reviewers spend time only on changes relevant to each concern. The correctness lens catches
  defects outside the narrower concerns. Agents are most likely to stray from expectations on taste,
  intent and tests, so each gets its own lens.
- An author who patches each finding separately can end up changing the same logic in successive
  reviews or expanding a redesign to follow a separate specification. The first review gives the
  design lens the whole diff to question the approach. Later reviews focus on changes since the
  previous review.
- Authors can promise more in the pull request body than the task needs. The design lens flags that
  excess.

## Rejected alternatives

| Option                | Why not                                                                                                                                                          |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One whole-diff review | Each call incurs the cost of reviewing the whole diff and gives each concern less attention.                                                                     |
| A performance lens    | The owner had no measurements showing a need in October 2026. The correctness lens flags performance defects it finds, and the static stage checks input bounds. |
