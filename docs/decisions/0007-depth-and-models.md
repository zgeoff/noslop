# 0007: Choose review depth from static evidence

- Date: 2026-10-17
- Updated: 2026-12-21
- Decided by: the owner
- Status: decided

## Decision

noslop chooses one depth per review from static evidence. Light, Standard and Deep default to low,
medium and high effort. Deep runs the same calls as Standard.

Light requires a small, low-risk change. Infrastructure changes, affected consumers and files with
previously missed defects rule out Light. The line limit does not apply to changes that touch only
tests or only docs. Deep covers substantial changes to files covered by a risk class, changes across
many packages, breaking markers in the title or body, and changes that affect consumers in other
repos. Other changes are Standard. On regular reviews, each matched risk class requires its lenses.
Sync, release and docs-only reviews use their own lens sets.

Lenses get the whole change by default. Prompt limits can narrow or split the input. Later reviews
can focus on changed patches. With two or more model findings at any depth, one merge pass keeps one
finding per defect per file unless disabled. The first review of a pull request can run a design
pass after merging findings.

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
| Model-based risk scoring                                                             | Adds a call and can vary between runs.                                                                       |
| Routine chunking by file or package                                                  | Lost context and added calls without improving measured recall (2026-10).                                    |
| The whole change on every call                                                       | Large changes can exceed prompt limits. Later reviews can use changed patches.                               |
| Deep for any marked risk class                                                       | One path or detector match sends too many changes to Deep.                                                   |
| Light with no size limit                                                             | Light covered large changes and included more high-priority defects and previously missed defects (2026-10). |
| A Deep sweep for missed findings                                                     | Added calls and tokens without finding another labelled defect (2026-10).                                    |
| Verify Deep findings and switch from Standard to Deep verification on a confirmed P1 | Added a call and dropped no findings in three Deep reviews (2026-10).                                        |
| Merge repeats by title alone                                                         | A renamed duplicate can look less alike than two distinct defects.                                           |
| Always end with the merge pass                                                       | The first review can inspect the design after merging lens findings.                                         |
