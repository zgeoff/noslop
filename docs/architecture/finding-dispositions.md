# Finding dispositions

noslop keeps a posted finding open until its latest disposition satisfies the rules for that
answer. A `fixed` reply asks noslop to check the fix at the pull request head, even when the reply
names a commit. A review can leave the finding open, confirm the fix, or reopen a finding it
reports again. The `noslop` check fails on any open finding, including a P3, and leaves merge
policy and review freshness to the repository.

```mermaid
stateDiagram-v2
    [*] --> Open: Finding posted
    Open --> Open: Fixed reply awaits a verdict
    Open --> Answered: Fix confirmed or other answer accepted
    Answered --> Open: Latest answer no longer qualifies
    Answered --> Open: Current summary reports the confirmed finding again
```

A disposition is a typed answer to a finding. A fix check is a focused verdict on whether that
finding still holds. The summary marker is the machine-readable part of the App's review summary
where the reporter keeps confirmations and the findings the review still reports.

[Review trust](./review-trust.md) covers the base branch policy, and
[publishing reviews](./publishing-reviews.md) covers how a result becomes the current summary.

## Replies

noslop reads answers on the App's finding comments. An inline reply belongs to its thread, and a
conversation reply names a finding posted in the conversation by ID. A comment can hold multiple
findings, so noslop tracks answers by finding ID even when a single inline reply addresses the
whole comment. noslop ignores a block if any ID line lacks a parseable answer. The check
writer can reply with the accepted forms, and unparsed replies leave the previous disposition in
effect. The latest parsed answer controls even when it fails the rules for its kind.

noslop accepts `not-a-defect` with a reason. A later review suppresses a report that matches a
finding whose latest answer is `not-a-defect`. Matching code or nearby lines can preserve the
dismissal for the same criterion and rule in the same file. A new P1 or `security-defect` report
must match by ID.

noslop requires GitHub repository admin permission for `accepted-risk`. For `deferred`, it
checks that a GitHub issue exists or that an external key matches `issueKeys` on the base branch.
The pattern alone suffices for an external key. noslop refuses deferral for code the change wrote,
as well as for P1, security lens and risk-class findings. It treats paths marked `synced` as code
the change did not write.

## Fix checks

A normal review checks pending `fixed` answers whose findings it did not report by ID. A fresh
report already gives noslop a reason to keep the finding open.
`noslop review --pr <number> --fixes-only` checks pending answers without running the lenses for
new findings. It can record fix verdicts without advancing the baseline used for
[review scope](./review-scope.md).

The model judges the finding against the code and pull request description at review time. noslop
traces the original line to the head and can fall back to the whole file. A commit
on the head's side of the merge base can point to a fix in another file, so noslop can include its
patch and the files it touched as they stand at the head. If a rebase or squash makes that hint
unusable, noslop can still judge the fix from the head and its diff from the merge base. For a
static finding, noslop reruns the static checks on that change and can use the original location to
distinguish a persisting report from one elsewhere.

noslop omits evidence in whole pieces to fit the model call. When required evidence exceeds its
limit or the call fails, noslop leaves the fix unjudged. A negative verdict counts as a report and
keeps a finding answered `fixed` open. Silence from a later lens review can mean that the review
skipped the relevant code, so silence alone earns no confirmation.

## Confirmations and the check

The reporter matches a fresh verdict by finding ID and records confirmation against the `fixed`
answer it sees when posting, including the commit text or the empty value for a bare `fixed`.
It carries an earlier confirmation forward for that pair when the review leaves the finding alone.
A report in the new summary prevents carryover. A changed commit hint cannot reuse the earlier
confirmation, while a commit's disappearance alone leaves it intact. Before confirmation,
an ancestry check can explain that a named commit has yet to be read. Ancestry cannot supply the
verdict.

The check and `noslop findings --json` judge the latest replies against the App's summary and
the live permission and issue evidence. SQLite can record replies for later use, while the check
gets its evidence from GitHub. The check fails if an App comment has an unreadable marker with the
finding marker prefix, and the listing refuses to return a partial set. The reporter marks a shared
comment fixed when it has confirmations for all findings in the comment. The reporter tries to resolve
inline threads after marking comments fixed, independently of the summary verdict.
