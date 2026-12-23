# Publishing reviews

With SQLite and GitHub selected, noslop attempts the SQLite write before the GitHub post. A saved
record survives a failed GitHub post, so a later post can recover findings that never reached the
pull request. The reporter reads GitHub comments to recognize retries and leave later reviews in
place.

```mermaid
flowchart LR
    Review[Review result] --> SQLite[SQLite reporter]
    Review --> GitHub[GitHub reporter]
    SQLite -.->|Recorded findings| GitHub
    Saved[Saved review result] --> Post["noslop post"] --> GitHub
    GitHub <-->|Comments and summary| PR[Pull request]
    GitHub --> Check[Check on the current head]
```

A reporter sends a result to one destination. A marker is data at the end of a GitHub comment that
noslop reads back as posting state.

[Review trust](./review-trust.md) covers what the posting command verifies.
[Finding dispositions](./finding-dispositions.md) covers how GitHub replies and confirmed fixes
affect the check.

## The review record

The CLI selects reporters through `report` or its `--report` override and gives them the same
`ReviewResult`. The JSON file and webhook carry the full result. The CLI writes its own output
separately. With `--json`, it writes the result to stdout. A missing reporter or a failed reporter
makes the command exit with an error after the CLI has tried the other reporters, so a failure at
one destination can leave a valid result at another.

SQLite records the review, its calls, and its accepted and dropped findings in one transaction. It
rejects a duplicate review ID and leaves the first record intact. GitHub runs last, so after writing
the summary it can link matching findings across the pull request's stored reviews. The store can
also retain the dispositions GitHub reads for the check. Failures to save these links or
dispositions are warnings because the check uses GitHub state directly.

## GitHub posts and retries

The GitHub reporter requires a pull request and posts as the App whose comments noslop recognizes.
It uses readable markers from that App to identify posted findings, including findings sharing a
comment. It reads the summary and counts the findings listed there as filed to issues. The reporter
writes posted run IDs and the posting run's start time into the summary.

The reporter serializes posts with the same owner, repo, and pull request number within one process,
so a queued post reads what the prior attempt left behind even if that attempt failed. When the
latest run retries, the reporter can finish missing writes without listing the run twice or
reposting findings it can already see. A run listed before the latest leaves the findings and
summary untouched. If either the summary or an unlisted run names the current head and the other
does not, the one that does wins. Otherwise, an unlisted run leaves them untouched if the summary
records a start time and the run started earlier.

In a folded section, the summary lists findings the [filter pass](./review-scope.md#the-filter-pass)
dropped, each with its reason. When the list would push the summary past the length GitHub allows a
comment, the summary leaves the section out, and SQLite still holds each reason. A dropped finding
gets no comment of its own and never affects the check. When an earlier review already posted the
finding, its thread stays open until it has an [answer](./finding-dispositions.md).

The reporter writes the summary only after writing the findings. Even an older retry can refresh the
check using GitHub state and the head read for that check. If the pull request's base branch differs
from the one in the policy the reporter read, the reporter refuses to set the check. The reporter
may have already posted the finding comments and summary.

The reporter spaces out finding writes to avoid hitting rate limits. If GitHub rejects an inline
comment's location, the reporter can post the finding in the pull request conversation. The reporter
can back off when GitHub rate-limits a request. If the reporter cannot tell whether GitHub created a
finding comment, it checks the existing comments on a later post. The reporter can retry edits,
summary writes, and check runs after server errors. If GitHub created a summary before returning an
error, a retry can leave two summaries. Later reads use the latest readable summary.

## Findings an earlier post missed

When a run can write the summary, the reporter can check recorded findings for the same pull request
against the IDs of the posted findings and the findings in the incoming result. For each finding ID,
SQLite chooses the copy from the review with the latest start time. For an ID missing from both
sets, the reporter can post a conversation comment with the stored commit and lines, so the finding
keeps its original location even if the current diff has moved. This can recover findings even when
the incoming result reports none.

An App comment with a finding marker prefix but no readable finding marker blocks recovery from
SQLite because the poster cannot tell which finding the comment already holds. The unreadable marker
keeps the check from passing. The store reader warns about unreadable copies and returns the
readable copies it chose. A failed store read leaves the poster with the incoming result and GitHub
state.

## Posting a saved result

After any required [verification](./review-trust.md#verification-before-posting), `noslop post` can
finish posting findings from a saved result and refresh the check from GitHub. The CLI gives the
GitHub reporter access to SQLite only when the review selects both reporters, because opening the
store can create it. `noslop post` cannot recover findings from SQLite or save comment links and
dispositions there. `noslop post` exits with an error when it skips a run that has findings missing
from the pull request, unless a clean lens review of a newer push replaced that run.
