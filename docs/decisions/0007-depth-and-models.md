# 0007: Choose review depth from static evidence

- Date: 2026-10-17
- Updated: 2026-12-23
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
can focus on changed patches.

At any depth, when there is at least one model finding, noslop runs one filter pass unless the
config disables it. The pass runs on the review's model at medium effort by default. It reads the
findings with the change, the rules and the repo's vision, and drops a finding when acting on it
costs more than the failure it prevents. It also keeps one finding per defect per file. The author
can read each dropped finding and the reason for it. The first review of a pull request can run a
design pass after the filter pass.

See [Review scope](../architecture/review-scope.md) for how noslop gathers static evidence and
builds prompts.

## Why

- Static scoring is repeatable and needs no model call. Lower effort saves time and tokens. Favor
  fewer calls when they yield equally useful reviews.
- Risk markers are common in tooling and infrastructure. Even small infrastructure changes can
  deploy or provision resources.
- Lenses need context to judge changes.
- A lens told to find problems reports them whether or not they are worth fixing. In nine reviews of
  one ten-line change, every review asked for a permanent test of a one-line setting, even when the
  lens prompt asked for proportion. The filter's prompt dropped that request in ten of ten runs. In
  two runs over 114 past findings, it kept all 21 that were serious, silent or irreversible
  (2026-12).
- Weighing a finding takes judgement and a look at the code, so the filter pass runs on the review's
  model.

## Rejected alternatives

| Option                                                                               | Why not                                                                                                                                                               |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One depth for every change                                                           | Small changes can cost too much, and risky changes can get too little review.                                                                                         |
| Model-based risk scoring                                                             | Adds a call and can score the same change differently across runs.                                                                                                    |
| Routine chunking by file or package                                                  | Chunking lost context and added calls. Measured recall did not improve (2026-10).                                                                                     |
| The whole change on every call                                                       | Large changes can exceed prompt limits. Later reviews can use changed patches.                                                                                        |
| Deep for any marked risk class                                                       | One path or detector match sends too many changes to Deep.                                                                                                            |
| Light with no size limit                                                             | Light covered large changes and included more high-priority defects and previously missed defects (2026-10).                                                          |
| An extra Deep pass to look for missed findings                                       | Added calls and tokens without finding another labelled defect (2026-10).                                                                                             |
| Verify Deep findings and switch from Standard to Deep verification on a confirmed P1 | Added a call and dropped no findings in three Deep reviews (2026-10). It asked whether each finding was true. The filter pass asks whether a finding is worth fixing. |
| Ask each lens to weigh its own findings                                              | The lenses reported the same disproportionate finding whatever their prompt said about proportion (2026-12).                                                          |
| List in code the kinds of finding the filter pass can't drop                         | The prompt states the principle, and the model applies it to the change it reads.                                                                                     |
| Merge repeats by title alone                                                         | Two distinct defects can have more similar titles than a finding and its renamed duplicate.                                                                           |
| Always end with the filter pass                                                      | The first review can inspect the design after the filter pass weighs the lens findings.                                                                               |

## Changes

- 2026-12-23: replace the merge pass, which only grouped duplicates, with a filter pass that also
  drops findings not worth fixing.
