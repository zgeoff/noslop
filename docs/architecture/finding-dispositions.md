# Finding dispositions

noslop keeps a posted finding open until the latest disposition meets the rules for its type. noslop
checks `fixed` replies at the pull request head, even when they cite a commit. If noslop reports the
finding again after confirming a fix, it reopens the finding. The `noslop` check fails on any open
finding, including a P3. Each repository sets its own merge and review freshness requirements.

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
addresses the whole comment. The ID survives line shifts. The ID of a model finding can change with
the lens, path, rule or criterion, or normalized title. The ID of a static finding can change with
the path or the name of the code it reports on, such as a function or a test. For a static finding
about the whole pull request, such as a missing version bump, the ID leaves out the path. noslop
ignores an entire block if it cannot parse the answer on any line with a finding ID. When writing
the check, noslop can reply with the accepted forms. A reply that noslop cannot parse leaves the
previous disposition in effect. The latest parsed answer applies even when it fails the rules for
its type.

noslop accepts `not-a-defect` with a reason. A later review suppresses a report that matches a
finding whose latest answer is `not-a-defect`. Matching code or nearby lines can preserve the
dismissal for the same criterion and rule in the same file. A new P1 or `security-defect` report
must match by ID, and so must a static finding. When the answered ID was built from a static
finding's title, matching code or nearby lines still preserve the dismissal of a P2 or P3.

noslop requires GitHub repository admin permission for `accepted-risk`. For `deferred`, it checks
that a GitHub issue other than the pull request itself exists or that an external key matches
`issueKeys` on the base branch. For an external key, the pattern match is enough. noslop refuses
deferral for findings on code written in the pull request. It also refuses deferral for P1, security
lens and risk-class findings. It treats paths marked `synced` as code written outside the pull
request.

## Fix checks

In a normal review, noslop checks pending `fixed` answers unless it reports the same finding ID
again. A fresh report keeps the finding open. `noslop review --pr <number> --fixes-only` checks
pending answers without running the lenses for new findings. It can record fix verdicts without
advancing the baseline used for [review scope](./review-scope.md).

The model judges the finding against the code and pull request description at review time. noslop
traces the original line to the head and can fall back to the whole file. When the head's history
includes the named commit and the merge base's history excludes it, noslop can use the commit to
find a fix in another file. noslop can include the commit's patch and read each file it changed at
the head. If a rebase or squash makes the commit reference unusable, noslop can judge the fix from
the head and the diff from the merge base to the head. For a static finding, noslop reruns the
static checks on that change and can use the original location to identify a repeat finding.

When noslop can use the named commit, it drops whole pieces of evidence to fit the call. Without a
usable commit, noslop can use the diff for the file with the finding if the full diff exceeds the
file limit. noslop leaves the fix unjudged if the head code or fallback diff exceeds the file limit,
the required evidence cannot fit, or the call fails. If the fix check finds that the problem
persists, noslop counts the verdict as a report and keeps the finding open despite the `fixed`
reply. A later lens review may skip the relevant code, so the absence of a report alone cannot
confirm a fix.

## Confirmations and the check

The reporter matches a fresh verdict by finding ID. When posting, it records confirmation against
that ID and the parsed commit hash, or an empty value when the reply has no recognized hash. It
carries an earlier confirmation forward for the same pair when the new summary leaves the finding
out. The reporter reuses a confirmation only if the parsed hash stays the same, even if the commit
disappears. Before confirmation, an ancestry check can show that noslop has yet to read the named
commit. The fix check determines the verdict.

The check and `noslop findings --json` judge the latest replies against the App's summary and the
live permission and issue evidence. noslop can store replies in SQLite for later use. The check gets
its evidence from GitHub. If an App comment has an unreadable marker with the finding marker prefix,
the check fails and `noslop findings --json` refuses to return a partial set. The reporter marks a
shared comment fixed when it has confirmations for all findings in the comment. The reporter tries
to resolve inline threads after marking comments fixed, regardless of the summary verdict.
