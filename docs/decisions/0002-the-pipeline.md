# 0002: The pipeline

- Date: 2026-10-17
- Updated: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

The repository runs all lint checks before noslop reviews a change. Noslop runs one shared static
analysis stage on every change, including changes with no code. Noslop uses the results to choose
review routes and decide which lenses to run. It reports static analysis findings without calling a
model. Each lens uses the results it needs and judges only what static analysis cannot decide.

At any depth, if there are two or more model findings and merging is enabled, noslop merges them in
one low-cost model pass. It keeps one finding per defect in each file. Noslop then runs
[the design lens](0005-the-lens-set.md) on the first review of a pull request.

## Why

- Static analysis gives the same answer on every run without a model call.
- All lenses share one parse, so noslop can add a lens without parsing again.
- Lenses add noise when they repeat the repository's lint checks.
- A low-cost model recognises duplicates from the findings alone.

## Rejected alternatives

| Option                             | Why not                                                                                                         |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Run lint inside noslop.            | Noslop would repeat the repository's checks and depend on its lint setup.                                       |
| Parse separately for each lens.    | Noslop would pay to parse the same input for each lens, and lenses could get different results.                 |
| Send the whole diff to every lens. | Noslop would pay to process the whole diff on each call, and each lens would read code unrelated to its review. |
| Merge findings by title alone.     | Different defects can have similar titles.                                                                      |
| Always end with merging.           | The first pull request review needs a design pass.                                                              |
