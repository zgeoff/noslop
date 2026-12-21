# Publishing reviews

With SQLite and GitHub selected, noslop attempts the SQLite write before the GitHub post. A saved record survives a failed GitHub post, so a later post can recover findings that never reached the pull request. GitHub comments hold the state that lets the poster recognize a retry and leave a later review in place.

```mermaid
flowchart LR
    Review[Review result] --> SQLite[SQLite reporter]
    Review --> GitHub[GitHub reporter]
    SQLite -.->|Recorded findings| GitHub
    Saved[Saved review result] --> Post["noslop post"] --> GitHub
    GitHub <-->|Comments and summary| PR[Pull request]
    GitHub --> Check[Check on the current head]
```

A reporter sends a result to one destination. A marker is data at the end of a GitHub comment that noslop reads back as posting state.

[Review trust](./review-trust.md) covers what the posting command verifies. [Finding dispositions](./finding-dispositions.md) covers how GitHub replies and confirmed fixes affect the check.

## The review record

The CLI selects reporters through `report` or its `--report` override and gives them the same `ReviewResult`. The JSON file and webhook carry the full result. The CLI emits its own output separately, with `--json` selecting the result on stdout. A missing reporter or a failed reporter makes the command exit with an error after the other reporters have had their turn, so a failure at one destination can leave a valid result at another.

SQLite records the review, its calls, and its accepted and dropped findings in one transaction. It rejects a duplicate review ID and leaves the first record intact. GitHub runs last, so after writing the summary it can link matching findings across the pull request's stored reviews. The store can also retain the dispositions GitHub reads for the check. Failures to save these links or dispositions are warnings because the check uses GitHub state directly.

## GitHub posts and retries

The GitHub reporter requires a pull request and posts as the App whose comments noslop recognizes. It uses readable markers from that App to identify posted findings, including findings sharing a comment. It counts findings listed as filed to issues in the summary it reads. The reporter writes posted run IDs and the posting run's start time into the summary.

The reporter serializes posts with the same owner, repo, and pull request number within one process, so a queued post reads what the prior attempt left behind even if that attempt failed. When the latest run retries, the reporter can finish missing writes without listing the run twice or reposting findings it can already see. A run listed before the latest, or an unlisted run that started before the summary's start time, leaves the findings and summary untouched. For an unlisted run, the time comparison requires a start time in the summary.

The reporter writes findings before the summary so a completed summary follows the finding writes. Even an older retry can refresh the check using GitHub state and the head read for that check. If the pull request names a different base branch from the policy the reporter read, it refuses to set the check. The finding comments and summary can already be in place when that happens.

The reporter paces finding writes to reduce rate-limit refusals. When GitHub rejects an inline batch with `422`, the reporter tries each comment separately and posts those still refused with `422` in the pull request conversation. The retry policy can back off on rate limits and leaves a finding creation with an uncertain outcome for a later post to reconcile from the comments. Edits, summary writes, and check runs can retry after server errors. If GitHub saved a summary creation before returning an error, the retry can leave two summaries and later reads use the latest readable one.

## Findings an earlier post missed

When a run can write the summary, the reporter can check recorded findings for the same pull request against the posted finding IDs and the findings in the incoming result. SQLite chooses the copy of each finding ID by latest review start time. For an ID missing from both sets, the reporter can post a conversation comment with the stored commit and lines, so the finding keeps its original location even if the current diff has moved. This can recover findings even when the incoming result reports none.

An App comment with a finding marker prefix but no readable finding marker blocks recovery from SQLite because the poster cannot tell which finding the comment already holds. The unreadable marker also keeps the check from passing. The store reader warns about unreadable copies and returns the readable copies it chose. A failed store read leaves the poster with the incoming result and GitHub state.

## Posting a saved result

`noslop post` reads a saved JSON result and uses the same GitHub reporter, with verification on by default. With `--no-verify` it still requires a valid result, a pull request, and App credentials. It can finish posting findings present in the saved result and refresh the check from GitHub. The CLI gives the GitHub reporter access to SQLite only when the review selects both reporters, because opening the store can create it. This leaves `noslop post` without the ability to recover findings held in SQLite or save comment links and dispositions there.
