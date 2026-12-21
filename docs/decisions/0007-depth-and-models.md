# 0007: Choose review depth from static evidence

- Date: 2026-10-17
- Updated: 2026-10-18
- Decided by: the owner
- Status: decided

## Decision

noslop picks Light, Standard or Deep with default efforts of low, medium or high. Deep runs
Standard’s calls at high effort.

Light requires all of these conditions:

- No risk-class match, static risk evidence, infrastructure change, affected consumer or past missed
  defect in a changed file.
- At most two packages.
- At most 400 changed non-generated lines, unless the change touches only tests or only docs.

Deep requires any of these conditions:

- At least 100 changed lines in a matched risk class’s paths or 50 deleted lines in paths that force
  lenses.
- At least six packages, a breaking marker in the pull request title or an affected consumer in
  another repo.

Other changes are Standard. Thresholds are configurable. Risk classes force their lenses on regular
reviews. Sync, release and docs-only reviews use their own lens sets.

## Why

- Static scoring is repeatable and saves model calls.
- Lower effort saves time and tokens. Even small infrastructure changes can deploy or provision
  resources.

## Rejected alternatives

| Option                                                                     | Why not                                                                 |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| One depth for every change                                                 | Small changes cost too much or risky changes get too little review.     |
| Model-based scoring                                                        | Adds a call and can vary across runs.                                   |
| Deep for any risk-class match                                              | The October 2026 replay sent 40% of sampled pull requests to Deep.      |
| Light with no line limit                                                   | Light held more past P1s and missed defects in the October 2026 replay. |
| Extra gap or verification calls at Deep, including a step up from Standard | No extra labelled defects or dropped findings in October 2026.          |
