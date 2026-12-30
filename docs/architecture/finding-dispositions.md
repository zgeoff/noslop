# Finding dispositions

noslop keeps a posted finding open until the latest disposition meets the rules for its type. noslop
checks `fixed` replies at the pull request head, even when they cite a commit. If noslop reports the
finding again after confirming a fix, it reopens the finding. When an author who isn't a repository
admin replies `not-a-defect` or `accepted-risk`, the finding stays open until a re-check accepts the
reason. The `noslop` check fails on any open finding, including a P3. Each repository sets its own
merge and review freshness requirements.

```mermaid
stateDiagram-v2
    [*] --> Open: Finding posted
    Open --> Open: Answer awaits a re-check
    Open --> Answered: Re-check confirms the answer, or it needs none
    Answered --> Open: Latest answer no longer qualifies
    Answered --> Open: Current summary reports the confirmed finding again
```

A disposition is a typed answer to a finding. A re-check determines whether the answer holds. A fix
check judges a `fixed` answer, and a reason check judges the reason of a `not-a-defect` or
`accepted-risk` answer. The reporter stores confirmations and findings that the review still reports
in the summary marker, the machine-readable part of the App's review summary.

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
ignores an entire block if it cannot parse the answer on any line of the list that opens the reply.
Below the first line of evidence, only an ID followed by an answer starts another answer. When
writing the check, noslop can reply with the accepted forms. A reply that noslop cannot parse leaves
the previous disposition in effect. The latest parsed answer applies even when it fails the rules
for its type.

The reason of `not-a-defect` or `accepted-risk` is the rest of the first line and every line below
it, up to the next line that answers another finding by its ID. From a repository admin, either
answer counts at once. From anyone else, it counts once a [reason check](#reason-checks) accepts it.
A later review suppresses a report that matches a finding whose latest answer is `not-a-defect`.
Matching code or nearby lines can preserve the dismissal for the same criterion and rule in the same
file. A new P1 or `security-defect` report must match by ID, and so must a static finding. When the
answered ID was built from a static finding's title, matching code or nearby lines still preserve
the dismissal of a P2 or P3.

For `deferred`, noslop checks that a GitHub issue other than the pull request itself exists or that
an external key matches `issueKeys` on the base branch. For an external key, the pattern match is
enough. noslop refuses deferral for findings on code written in the pull request. It also refuses
deferral for P1, security lens and risk-class findings. It treats paths marked `synced` as code
written outside the pull request.

## Fix checks

In a normal review, noslop checks pending `fixed` answers unless it reports the same finding ID
again. A fresh report keeps the finding open. A finding that the
[filter pass](./review-scope.md#the-filter-pass) drops counts as not reported, so its `fixed` answer
still gets a check. `noslop review --pr <number> --fixes-only` checks pending answers of every kind
without running the lenses for new findings. It can record verdicts without advancing the baseline
used for [review scope](./review-scope.md). With no open finding, it calls no model, posts its
summary for the current head and passes the check.

A fix check judges the defect the finding states. The finding's `Fix:` line is one way to close it,
so another change that closes the stated defect counts as fixed. The finding stays open while the
case it describes still fails, or while the test it asks for would pass with the code broken. Once
that case is closed, something smaller can be left, such as a rarer case or a defect that the fix's
own lines brought in. A model then keeps the finding open only when what is left breaks what the
pull request set out to do in ordinary use, or when the person it reaches wouldn't notice it or
couldn't put it right. It says what is left, and raises no new finding.

An author can also close a finding by taking the change back. When the code that caused the defect
reads as it does on the base branch, the finding closes, even when the base has the same defect. It
stays open when a problem the pull request set out to solve is then left unsolved. Because the
author can have edited the description, the model also reads the lines the fix removed. When those
lines did part of the work, the finding closes only if the description says that the work was taken
out and how the pull request solves the same problem without it.

The model judges the finding against the code and pull request description at review time. noslop
traces the original line to the head and can fall back to the whole file. When the head's history
includes the named commit and the merge base's history excludes it, noslop can use the commit to
find a fix in another file. noslop can include the commit's patch and read each file it changed at
the head. If a rebase or squash makes the commit reference unusable, noslop can judge the fix from
the head and the diff from the merge base to the head. For a static finding, noslop reruns the
static checks on that change and can use the original location to identify a repeat finding. It
keeps the finding open when the lines that replaced the reported code bring a static finding they
didn't hold before.

When noslop can use the named commit, it drops whole pieces of evidence to fit the call. Without a
usable commit, noslop can use the diff for the file with the finding if the full diff exceeds the
file limit. noslop leaves the fix unjudged if the head code or fallback diff exceeds the file limit,
the required evidence cannot fit, or the call fails. If the fix check finds that the problem
persists, noslop counts the verdict as a report and keeps the finding open despite the `fixed`
reply. A later lens review may skip the relevant code, so the absence of a report alone cannot
confirm a fix.

## Reason checks

A reason check judges the latest reason of an open finding from an author who isn't a repository
admin, in a normal review and in a `--fixes-only` run. A report of the same finding ID doesn't stop
the check, because no lens reads replies.

- For `accepted-risk`, the reason has to say whom the failure reaches, whether they would notice and
  whether it can be undone. The check rejects a reason that leaves one out.
- noslop rejects a non-admin's `accepted-risk` on a security lens finding, a security defect or a
  data loss without a model call. The model also rejects one when the finding states such a failure
  under another criterion.
- For `not-a-defect`, the reason and its evidence have to show that the defect does not happen, or
  that nobody would meet it. For a security finding, they have to show that the defect does not
  happen, or that only people the owner already trusts with the access it takes could cause it.

The model can accept a weak reason. The reason stays in the finding's thread, where the repository
owner can read it.

## Confirmations and the check

The reporter matches a fresh verdict by finding ID and by the answer the check judged, so an answer
that changes during a review stays unconfirmed. When posting, it records a fix confirmation against
the ID and the parsed commit hash, or an empty value when the reply has no recognized hash. It
records a reason confirmation against the ID, the kind of answer and a hash of the reason, so a new
reason needs a new verdict. It carries an earlier confirmation forward when the new summary leaves
the finding out. A lens report of the same finding doesn't revoke an accepted reason. The reporter
reuses a fix confirmation only if the parsed hash stays the same, even if the commit disappears.
Before confirmation, an ancestry check can show that noslop has yet to read the named commit. The
fix check determines the verdict.

The check and `noslop findings --json` judge the latest replies against the App's summary and the
live permission and issue evidence. noslop can store replies in SQLite for later use. The check gets
its evidence from GitHub. With `--json`, `noslop check` and `noslop findings` give the latest answer
of each open finding as its kind and text, or `null`. If an App comment has an unreadable marker
with the finding marker prefix, the check fails and `noslop findings --json` refuses to return a
partial set. The reporter marks a shared comment fixed when it has confirmations for all findings in
the comment. The reporter tries to resolve inline threads after marking comments fixed, regardless
of the summary verdict.
