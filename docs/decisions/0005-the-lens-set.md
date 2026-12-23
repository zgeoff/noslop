# 0005: The lens set

- Date: 2026-10-17
- Updated: 2026-12-23
- Decided by: the owner
- Status: decided

## Decision

When a change touches one of 13 review concerns, noslop gives the corresponding lens the relevant
diff. The naming, shape and comments lens reviews code comments alongside the code. It reports every
new suppression of a lint rule against casts and every `any` value that reaches typed code. It also
checks new one-off scripts that stay in the project after use.

The fourteenth lens, design, runs only on the first review of a pull request, after noslop filters
the other lenses’ findings. It takes the task from the pull request body alone. It uses the findings
and the whole diff to look for a better way to do the task. The other lenses read the linked issue
when the pull request closes one.

See [review scope](../architecture/review-scope.md) for lens selection and later reviews.

## Why

- Reviewers spend time only on changes relevant to each concern. The correctness lens catches
  defects outside the narrower concerns. Agents are most likely to fall short on taste, intent and
  tests, so each gets its own lens.
- An author who patches each finding separately can change the same logic in successive reviews or
  expand a redesign to follow a separate specification. The first review gives the design lens the
  whole diff to question the approach. Later reviews focus on changes since the previous review.
- The design lens flags promises in the pull request body that go beyond what the task needs.

## Rejected alternatives

| Option                | Why not                                                                                                                                                          |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One whole-diff review | Each call incurs the cost of reviewing the whole diff and gives each concern less attention.                                                                     |
| A performance lens    | The owner had no measurements showing a need in October 2026. The correctness lens flags performance defects it finds, and the static stage checks input bounds. |

## Changes

- 2026-12-23: run the design lens after the filter pass, which replaces the merge pass.
