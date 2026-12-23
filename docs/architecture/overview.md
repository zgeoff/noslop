# From a Git change to a review

noslop turns a change between two commits into one review result. noslop can use the repository's
rules whether it runs on a developer's machine or an unattended runner. The review process can send
the result to GitHub directly or hand it to a separate posting process that holds the GitHub App
credentials. The GitHub check evaluates findings, so a repository can decide separately what review
coverage it requires for a merge.

```mermaid
flowchart LR
    Git[Git commits] --> Static[Static analysis]
    Static --> Result[Review result]
    Static --> Review[Optional model passes] --> Result
    Result --> Report[GitHub reporter]
    Result --> Post["noslop post"] --> Report
    Report --> State[Pull request comments and replies]
    State --> Check[GitHub check]
```

A finding is a reported problem in the change or one the change exposes. A [lens](review-scope.md)
reviews one concern, such as correctness. A [disposition](finding-dispositions.md) is a typed answer
that noslop parses from a reply to a finding.

## The commits under review

`noslop review` compares committed trees in a local clone, so staged and unstaged edits are outside
the diff. The local form defaults `--head` to `HEAD` and `--base` to that head's merge base with the
first usable ref among `origin/HEAD`, `main`, and `master`. `noslop review --pr <number>` tries to
fetch GitHub's commits through `origin` and compares the pull request's merge base and head. In pull
request mode, noslop refuses `--base` and `--head` so the result uses the commits GitHub identifies.

Static analysis reads `git diff` and committed file contents. noslop uses both to decide which model
calls to make and can report static findings without calling a model. One
[filter call](review-scope.md#the-filter-pass) weighs the model findings, drops those not worth
fixing and merges duplicates. Before a pull request has a lens baseline, the optional design pass
can read the findings the filter pass kept. The result records the dropped findings, call failures
and some gaps in review coverage. [Review scope](review-scope.md) covers what a run reads and what
the next run revisits.

## The review and posting processes

```mermaid
flowchart LR
    CLI[Review process] --> Git[Git diff in the local clone]
    CLI --> Lens[Lens, filter and design calls in the detached head worktree]
    CLI --> Fix[Fix calls in the temporary review directory]
    CLI -->|JSON result| Post[Separate posting process]
    CLI -->|Read pull request state| GH[GitHub API]
    CLI -->|Direct reporting| GH
    Post --> GH
    Check[Check process] -->|Read pull request state| GH
```

Lens, filter and design calls can read the code around the patch at the reviewed revision. noslop
reads policy from the pull request's base branch tip, even when the diff starts at an older merge
base. [Review trust](review-trust.md) covers policy, model access, and how noslop verifies a result
before posting.

`noslop review --pr <number> --json` writes the `ReviewResult` to stdout. The result carries the
target, commits, config hash, and review outcomes, so `noslop verify <file>` and
`noslop post <file>` can run without a clone or model CLI. An organisation can use the `webhook`
reporter to send the same JSON to its own relay service, where it can verify and post the review and
apply its merge policy.

## Review records

The review process treats the worktree and call files as temporary. A separate local cache keeps an
index of the base commit's code for reuse. The cache uses the base commit and stack settings as the
key. The `json` reporter can save the full result to a file. SQLite holds reviews, calls, findings,
dropped findings, dispositions, and reports of defects a review missed. GitHub keeps the comments,
replies, summary, and check runs. [Publishing reviews](publishing-reviews.md) covers how posting
uses these records.

The [eval](../runbooks/running-the-eval.md) replays labelled cases. It saves the runs so you can
score them, compare them, or resume an interrupted run.

## The GitHub check

The GitHub reporter writes the `noslop` check on the head it reads from GitHub.
`noslop check --repo <owner/name> --pr <number>` recomputes the outcome from GitHub state, writes it
as the App, and records dispositions in SQLite. The check calls no model. It fails on an open
finding or an unreadable finding marker in the App's comments. It can pass before a review covers
the head. `noslop review --pr <number> --fixes-only` judges the answers to open findings without
raising new ones. [Finding dispositions](finding-dispositions.md) covers which replies count and how
a review confirms a fix.
