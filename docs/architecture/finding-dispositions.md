# Finding dispositions

noslop keeps a posted finding open until the latest disposition meets the rules for its type. When
noslop checks a `fixed` reply, it judges the fix at the pull request head, even if the reply
includes a commit. A repeat report reopens the finding after noslop confirms a fix. The `noslop`
check fails on any open finding, including a P3, and leaves merge policy and review freshness to the
repository.

```mermaid
stateDiagram-v2
    [*] --> Open: Finding posted
    Open --> Open: Fixed reply awaits a verdict
    Open --> Answered: Fix confirmed or other answer accepted
    Answered --> Open: Latest answer no longer qualifies
    Answered --> Open: Current summary reports the confirmed finding again
```

A disposition is a typed answer to a finding. A fix check determines whether the finding still
holds. The reporter stores confirmations and findings that the review still reports in the summary
marker, the machine-readable part of the App's review summary.

[Review trust](./review-trust.md) covers the base branch policy, and
[publishing reviews](./publishing-reviews.md) covers how a result becomes the current summary.

## Replies

noslop reads replies to the App's finding comments. It reads inline replies in their threads and
uses the ID in a conversation reply to identify a finding posted in the conversation. A comment can
hold multiple findings, so noslop tracks answers by finding ID even when a single inline reply
addresses the whole comment. The ID survives line shifts but can change with the lens, path, rule or
criterion, or normalized title. noslop ignores an entire block if it cannot parse the answer on any
line with a finding ID. When writing the check, noslop can reply with the accepted forms. A reply
that noslop cannot parse leaves the previous disposition in effect. The latest parsed answer applies
even when it fails the rules for its type.

noslop accepts `not-a-defect` with a reason. A later review suppresses a report that matches a
finding whose latest answer is `not-a-defect`. Matching code or nearby lines can preserve the
dismissal for the same criterion and rule in the same file. A new P1 or `security-defect` report
must match by ID.

noslop requires GitHub repository admin permission for `accepted-risk`. For `deferred`, it checks
that a GitHub issue exists or that an external key matches `issueKeys` on the base branch. For an
external key, the pattern match is enough. noslop refuses deferral for findings on code written in
the pull request. It also refuses deferral for P1, security lens and risk-class findings. It treats
paths marked `synced` as code written outside the pull request.

## Fix checks

In a normal review, noslop checks pending `fixed` answers unless it reports the same finding ID
again. A fresh report keeps the finding open. `noslop review --pr <number> --fixes-only` checks
pending answers without running the lenses for new findings. It can record fix verdicts without
advancing the baseline used for [review scope](./review-scope.md).

The model judges the finding against the code and pull request description at review time. noslop
traces the original line to the head and can fall back to the whole file. A commit reachable from
the head but absent from the merge base's history can point to a fix in another file. noslop can
include that commit's patch and read each file it touched as of the head. If a rebase or squash
makes the commit reference unusable, noslop can still judge the fix from the head and its diff from
the merge base. For a static finding, noslop reruns the static checks on that change and can use the
original location to tell whether the same finding still holds.

For a usable named commit, noslop drops whole pieces of evidence to fit the call. Otherwise noslop
can use the diff for the file with the finding when the full diff exceeds the file limit. The fix
stays unjudged if the head code or fallback diff exceeds the file limit, the required evidence
cannot fit, or the call fails. A verdict that the finding still holds counts as a report and keeps
the finding open despite the `fixed` reply. A later lens review may skip the relevant code, so the
absence of a report alone cannot confirm a fix.

## Confirmations and the check

The reporter matches a fresh verdict by finding ID. When posting, it records confirmation against
that ID and the parsed commit hash, or an empty value when the reply has no recognized hash. It
carries an earlier confirmation forward for the same pair when the new summary leaves the finding
out. Changing the parsed hash prevents reuse of the earlier confirmation. The disappearance of the
commit by itself leaves the confirmation intact. Before confirmation, an ancestry check can show
that noslop has yet to read the named commit. The verdict comes from the fix check.

The check and `noslop findings --json` judge the latest replies against the App's summary and the
live permission and issue evidence. noslop can store replies in SQLite for later use. The check gets
its evidence from GitHub. If an App comment has an unreadable marker with the finding marker prefix,
the check fails and `noslop findings --json` refuses to return a partial set. The reporter marks a
shared comment fixed when it has confirmations for all findings in the comment. The reporter tries
to resolve inline threads after marking comments fixed, regardless of the summary verdict.
