# 0009: The merge loop

- Date: 2026-10-17
- Updated: 2026-11-07
- Decided by: the owner
- Status: decided

## Decision

noslop uses its own GitHub App identity to post each finding inline. The `noslop` check passes only
when every finding, from P1 to P3, has a valid reply in its thread in a form noslop accepts. Free
text leaves the finding open, and noslop shows which reply forms it accepts.

The repository's relay applies its merge policy, which can require passing CI checks or a review of
the latest commit. Without a relay, the repository can require the check in its branch rules.

Authors can report a fix, explain why a finding is wrong, defer it, or give a reason to accept the
risk. noslop verifies fixes at the pull request's latest commit. Only repository admins can accept
risk. Authors cite an existing issue when they defer a finding. noslop accepts a tracker key without
looking it up if it matches a configured pattern. The repository handles follow-up issues.

Authors can defer findings only on code written outside the pull request. This covers defects the
pull request exposes, cases where a consumer or fix is in another repository, and code marked as
synced from another repository. Authors cannot defer security findings, P1 findings, or findings in
areas marked as risky.

After a push, noslop [scopes the next review by net change](0018-later-review-scope.md) and omits
findings dismissed as incorrect. The check and `noslop findings --json` use the same answer rules.
An unreviewed push, failed lens call or failed reporter cannot change the check on its own.

## Why

- The App's identity keeps authors from passing off their own summary as the App's review.
- Requiring an answer to every finding lets repositories block merges with open findings.
- noslop considers only answers to findings. The relay handles review freshness and its own merge
  rules, including after a rebase or squash.
- It costs less to fix code in the pull request that introduced it.

## Rejected alternatives

| Option                                 | Why not                                                            |
| -------------------------------------- | ------------------------------------------------------------------ |
| Require answers only for P1 and P2     | P3 findings go unanswered.                                         |
| Drop the check                         | Repositories without a relay lose the check that can block merges. |
| Allow deferral by severity             | Authors can defer every finding below the cutoff.                  |
| Put a summary in the pull request body | Authors can claim the review found nothing.                        |
