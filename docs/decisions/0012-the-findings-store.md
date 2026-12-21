# 0012: The findings store

- Date: 2026-10-17
- Decided by: the owner
- Status: decided

## Decision

noslop owns one store for every finding and its disposition. Other tools read from the store and
keep no copies. Before shipping a change to prompts or grouping, noslop tests it by replaying a
labelled set of past changes at the commits originally reviewed.

For replay instructions, see [Running the eval](../runbooks/running-the-eval.md).

noslop measures each lens.

- Yield is the share of a lens's findings that end as `fixed`.
- Noise is the share of a lens's findings that end as `not-a-defect`. Pull request authors apply the
  `not-a-defect` label. A small sample of those labels gets an independent check.
- Assess recall from bugs that the review missed. Link each bug issue to the change that caused it
  and use the store to see which lenses ran on that change and what they reported.
- Measure cost and latency per call and per review depth.

## Why

- One owner keeps every reader on the same data.
- Measuring each lens shows which lenses justify their cost.
- Replaying known cases tests a change before it reaches a live pull request.

## Rejected alternatives

| Option                               | Why not                                             |
| ------------------------------------ | --------------------------------------------------- |
| Let each consumer keep its own copy. | The copies drift apart.                             |
| Measure only live reviews.           | A prompt change gets its first test after it ships. |
