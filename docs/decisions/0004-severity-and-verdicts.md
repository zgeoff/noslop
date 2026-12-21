# 0004: Severity and verdicts

- Date: 2026-10-17
- Updated: 2026-10-20
- Decided by: the owner
- Status: decided

## Decision

Assign each finding one named criterion with a fixed severity. Use severity to order the work.

- **P1** covers security defects, data loss, corruption, irreversible outcomes, outages, broken
  deploys or releases (including versions that a consumer's pin excludes), and wrong results on the
  main path.
- **P2** covers wrong behaviour on edge or failure paths, untested behaviour changes, violations of
  taste rules, names that make behaviour unclear, duplicate helpers, design defects, conflicts
  between instructions an agent loads, and wrong facts or failing steps in docs. It also covers
  unrequested work, unmet acceptance criteria, and false claims in the pull request description.
- **P3** covers other naming issues, comments, documentation wording, and noisy logs on hot or
  success paths.

Use `design-defect` only when the structure breaks a written rule and makes the next change harder.
Use only `taste-rule` for taste findings. When a finding cites a written rule, use the criterion and
severity for the defect it reports.

Mark a finding `CONFIRMED` after checking in the code how the defect occurs. If the lens cannot read
a fact the finding depends on, mark the finding `PLAUSIBLE` and name the fact. Keep a `PLAUSIBLE` P1
at P1 until someone checks that fact. Lower the severity only after checking evidence that supports
a lower-severity criterion.

## Why

- Fixed criteria help reviewers agree across runs.
- Readers can gauge how much to trust a finding and see which fact to check.
- Readers can overlook a serious risk if reviewers lower its severity before checking the facts.

## Rejected alternatives

| Option                                                    | Why not                                                    |
| --------------------------------------------------------- | ---------------------------------------------------------- |
| A fourth level for findings that need immediate attention | P1 covers those cases. Splitting P1 adds a judgement call. |
| A numeric confidence score                                | A score leaves the reader guessing what to check.          |
| Severity based on blast radius and reversibility          | Reviewers can judge both differently across runs.          |
