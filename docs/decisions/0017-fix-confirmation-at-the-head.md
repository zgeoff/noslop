# 0017: Fix confirmation at the head

- Date: 2026-10-21
- Updated: 2026-11-17
- Decided by: the owner
- Status: decided

## Decision

noslop confirms fixes at the current pull request head using the finding, current code and net patch
from the merge base. Authors can answer `fixed` alone or add a commit SHA. noslop uses a resolvable
SHA as a hint and ignores unresolved SHAs.

During a review, noslop checks an unconfirmed fix when its finding is absent from the review. It
uses a model for model findings and reruns static checks for static findings. Confirmation lasts
until a review reports the finding again. noslop then leaves the finding open and skips the fix
check. With `--fixes-only`, noslop checks fixes without running lenses or raising findings.

If required code or diff exceeds the file limit, noslop leaves the fix unjudged and the finding
open. noslop reports the reason in `noslop findings --json`. The relay can seek an owner override to
merge while the finding stays open.

When GitHub lists every changed file, noslop reviews only files whose net patches changed since the
last review that ran lenses. After a rebase, squash, restack or merge of the base, noslop has no
files to review when the patches stay the same. noslop reviews conflict resolutions and merge edits
when they change patches. GitHub patches omit file modes, so mode-only edits to files in the patch
can go unreviewed. If GitHub omits changed files, noslop reviews the entire change at each new head.

noslop keeps a finding open until its latest answer is valid. The noslop check fails while any
finding is open. An unreviewed push, failed lens call or failed reporter alone leaves that outcome
unchanged. The check and `noslop findings --json` use the same rules.

- `fixed` requires confirmation. For an open finding, noslop reports any SHA in the answer.
- `not-a-defect` is always valid.
- `deferred` requires an existing issue. Authors cannot defer P1, security or risk-class findings,
  or findings in code the pull request added or changed.
- `accepted-risk` requires a repository administrator.

The relay decides whether to merge. Repositories without a relay can require the check in branch
rules.

## Why

- The current head shows whether the fix holds through history changes. A model given truncated
  evidence could confirm a fix it never saw.
- The relay applies each repository's merge rules. If noslop also judged review freshness, the relay
  and noslop would both need special handling for rebases and squashes.

## Rejected alternatives

| Option                                     | Why not                                                                                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Judge the named commit                     | Rebases rewrite it, squashes remove it and restacks can move it into the base. Each needs separate handling. |
| Ignore the named commit                    | When only the finding's patch fits, the commit can show a fix elsewhere, such as a new test.                 |
| Confirm by silence                         | A review can skip the file, miss the finding after a failed call or predate the answer.                      |
| Check fixes for repeated findings          | A repeated finding shows that the fix failed. Checking the fix again adds cost.                              |
| Scope reviews by head SHA                  | Every push, rebase or merge of the base triggers a full review.                                              |
| Scope reviews by file contents at the head | Merging the base can change those contents while preserving the pull request's patch.                        |
| Drop the noslop check                      | Repositories without a relay lose their merge gate.                                                          |
| Fail only on P1 and P2 findings            | A pull request could merge before anyone reads its P3 findings.                                              |
| Drop `--fixes-only`                        | Once a relay reaches its review limit, confirming fixes would require a review that can raise findings.      |
