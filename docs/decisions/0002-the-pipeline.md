# 0002: The pipeline

- Date: 2026-10-17
- Updated: 2026-12-23
- Decided by: the owner
- Status: decided

## Decision

The repository runs all lint checks before noslop reviews a change. Noslop runs one shared static
analysis stage on every change, including changes with no code. Noslop uses the results to choose
review routes and decide which lenses to run. It reports static analysis findings without calling a
model. Each lens uses the results it needs and judges only what static analysis cannot decide.

After the selected lenses run, noslop [weighs their findings](0007-depth-and-models.md) in one
filter pass, which drops those not worth fixing and merges duplicates. Noslop runs
[the design lens](0005-the-lens-set.md) only on the first review of a pull request, after the filter
pass.

## Why

- Static analysis gives the same answer on every run without a model call.
- All lenses share one parse, so noslop can add a lens without parsing again.
- Lenses add noise when they repeat the repository's lint checks.

## Rejected alternatives

| Option                             | Why not                                                                                                         |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Run lint inside noslop.            | Noslop would repeat the repository's checks and depend on its lint setup.                                       |
| Parse separately for each lens.    | Noslop would pay to parse the same input for each lens, and lenses could get different results.                 |
| Send the whole diff to every lens. | Noslop would pay to process the whole diff on each call, and each lens would read code unrelated to its review. |

## Changes

- 2026-12-23: replace the merge pass with a filter pass that weighs each model finding.
