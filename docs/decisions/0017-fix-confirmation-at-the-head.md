# 0017: Fix confirmation at the head

- Date: 2026-10-21
- Updated: 2026-12-30
- Decided by: the owner
- Status: decided

## Decision

noslop confirms fixes at the current pull request head using the finding, current code and net patch
from the merge base. Authors can answer `fixed` alone or add a commit SHA. noslop uses a resolvable
SHA as a hint and ignores unresolved SHAs.

During a review, noslop checks an unconfirmed fix when its finding is absent from the review. It
uses a model for model findings and reruns static checks for static findings. Confirmation lasts
until a review reports the finding again. noslop then leaves the finding open and skips the fix
check. With `--fixes-only`, noslop judges the answer of each open finding without running lenses or
raising findings. With no open finding, it calls no model and posts its summary for the current
head.

A fix check judges the defect the finding states, so another change than the one the finding
suggests can close it. A fix can close that defect and still leave a rarer case, or bring a defect
of its own in its new lines. A model's finding then stays open only for a failure that breaks the
pull request's purpose in ordinary use, that goes unnoticed or that can't be put right.

Taking a change back closes the findings it caused, even when the base branch has the same defect.
An author can't close a finding by dropping work the pull request set out to do, whether or not the
description admits it, unless the pull request solves the same problem another way.

A model also judges a `not-a-defect` or `accepted-risk` reason from an author who isn't a repository
admin. For an accepted risk, it judges whom the failure reaches, whether they would notice and
whether it can be undone. A `not-a-defect` reason holds when the defect does not happen, or when
nobody would meet it. For a security finding, it holds when the defect does not happen, or when only
people the owner already trusts with the access it takes could cause it. An accepted reason lasts
until the author gives another one. A later report of the finding leaves it in place, because no
lens reads replies.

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
- `not-a-defect` from a repository admin is valid at once, and from anyone else requires
  confirmation.
- `deferred` requires an existing issue. Authors cannot defer P1, security or risk-class findings,
  or findings in code the pull request added or changed.
- `accepted-risk` from a repository admin is valid at once, and from anyone else requires
  confirmation. Only an admin accepts a security defect or a data loss.

The relay decides whether to merge. Repositories without a relay can require the check in branch
rules.

## Why

- The current head shows whether the fix holds through history changes. A model given truncated
  evidence could confirm a fix it never saw.
- The relay applies each repository's merge rules. If noslop also judged review freshness, the relay
  and noslop would both need special handling for rebases and squashes.
- A fix nearly always leaves something a model can name. When any remaining flaw kept a finding
  open, most of the extra rounds went on flaws that weren't worth a round.
- A finding blames the pull request for a defect. Once the pull request no longer makes the change
  that caused it, more rounds only ask the author to fix code that the base branch already has.
- When noslop refuses the answer that nobody would meet a failure, the author builds a guard for no
  one. A loss of data that nobody would meet loses nothing, so the answer holds there too. An
  attacker looks for what nobody meets in ordinary use, so it never closes a security finding.
- An agent with no admin permission can close a finding it can answer, and a full review runs once,
  so the list of open findings only gets shorter between reviews.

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
| Require an admin for every accepted risk   | An agent with no admin permission could never close a finding it rightly leaves unfixed.                     |
| Take any `not-a-defect` answer as valid    | Nobody would check the reason.                                                                               |

## Changes

- 2026-12-23: judge reasons from authors who aren't admins in the re-check, and judge each fix
  against the defect the finding states.
- 2026-12-24: stop keeping a finding open for any new defect, and weigh what the fix leaves or
  brings in.
- 2026-12-25: close a finding when the pull request takes back the change that caused it, and keep
  it open when that drops work the pull request set out to do.
- 2026-12-30: accept a `not-a-defect` reason that shows nobody would meet the failure or, for a
  security finding, that only people the owner already trusts could cause it.
