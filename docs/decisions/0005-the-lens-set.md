# 0005: The lens set

- Date: 2026-10-17
- Updated: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

When a change touches one of 13 review concerns, noslop gives the corresponding lens the relevant
diff. The naming, shape and comments lens reviews code comments alongside the code. It reports every
new suppression of a lint rule against casts and every `any` value that reaches typed code. It also
reads new scripts absent from package scripts and workflows. When a script ran once, the lens
reports it only if a rule in a rules file supports the finding.

The fourteenth lens, design, runs only on the first review of a pull request, after noslop merges
the other lenses’ findings. It takes the task from the pull request body alone. It uses the findings
and the whole diff to look for a better way to do the task. The other lenses read the linked issue
when the pull request closes one.

See [review scope](../architecture/review-scope.md) for lens selection and later reviews.

## Why

- Reviewers spend time only on changes relevant to each concern. The correctness lens catches
  defects outside the narrower concerns. Separate lenses check project rules, acceptance criteria
  and claims, and whether tests catch changed behaviour.
- An author who patches each finding separately can change the same logic in successive reviews or
  expand a redesign to follow a separate specification. The first review gives the design lens the
  whole diff to question the approach. Later reviews focus on changes since the previous review.
- The design lens reviews the approach against what the author promises in the pull request body.
  The intent lens checks the claims in the body.

## Rejected alternatives

| Option                | Why not                                                                                                                                                          |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One whole-diff review | Each call incurs the cost of reviewing the whole diff and gives each concern less attention.                                                                     |
| A performance lens    | The owner had no measurements showing a need in October 2026. The correctness lens flags performance defects it finds, and the static stage checks input bounds. |
