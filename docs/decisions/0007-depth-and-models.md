# 0007: Choose review depth from static evidence

- Date: 2026-10-17
- Updated: 2026-12-21
- Decided by: the owner
- Status: decided

## Decision

noslop chooses one depth per review from static evidence. Light defaults to low effort, Standard to
medium effort and Deep to high effort. Deep runs the same calls as Standard.

Light requires a small, low-risk change. Infrastructure changes, affected consumers and files with
previously missed defects rule out Light. Changes that touch only tests or only docs are exempt from
the line limit. Deep covers substantial changes to files in a risk class, changes across many
packages, pull requests with a breaking-change marker in the title or body, and changes that affect
consumers in other repos. Other changes are Standard. On regular reviews, each matched risk class
requires its lenses. Sync, release and docs-only reviews use their own lens sets.

Lenses get the whole change by default. Prompt limits can narrow or split the input. Later reviews
can focus on changed patches. At any depth, when there are two or more model findings, noslop runs
one merge pass unless merging is disabled. The pass keeps one finding per defect per file. The first
review of a pull request can run a design pass after merging findings.

See [Review scope](../architecture/review-scope.md) for how noslop gathers static evidence and
builds prompts.

## Why

- Static scoring is repeatable and needs no model call. Lower effort saves time and tokens. Favor
  fewer calls when they yield equally useful reviews.
- Risk markers are common in tooling and infrastructure. Even small infrastructure changes can
  deploy or provision resources.
- Lenses need context to judge changes. A low-cost model can recognize duplicates from findings
  alone.

## Rejected alternatives

| Option                                                                               | Why not                                                                                                      |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| One depth for every change                                                           | Small changes can cost too much, and risky changes can get too little review.                                |
| Model-based risk scoring                                                             | Adds a call and can score the same change differently across runs.                                           |
| Routine chunking by file or package                                                  | Chunking lost context and added calls. Measured recall did not improve (2026-10).                            |
| The whole change on every call                                                       | Large changes can exceed prompt limits. Later reviews can use changed patches.                               |
| Deep for any marked risk class                                                       | One path or detector match sends too many changes to Deep.                                                   |
| Light with no size limit                                                             | Light covered large changes and included more high-priority defects and previously missed defects (2026-10). |
| An extra Deep pass to look for missed findings                                       | Added calls and tokens without finding another labelled defect (2026-10).                                    |
| Verify Deep findings and switch from Standard to Deep verification on a confirmed P1 | Added a call and dropped no findings in three Deep reviews (2026-10).                                        |
| Merge repeats by title alone                                                         | Two distinct defects can have more similar titles than a finding and its renamed duplicate.                  |
| Always end with the merge pass                                                       | The first review can inspect the design after merging lens findings.                                         |
