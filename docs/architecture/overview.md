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

A finding is a reported problem in the change or one the change exposes. A lens reviews one concern,
such as correctness. A disposition is a typed answer that noslop parses from a reply to a finding.

## The commits under review

`noslop review` compares committed trees in a local clone, so staged and unstaged edits are outside
the diff. The local form defaults `--head` to `HEAD` and `--base` to that head's merge base with the
first usable ref among `origin/HEAD`, `main`, and `master`. `noslop review --pr <number>` tries to
fetch GitHub's commits through `origin` and compares the pull request's merge base and head. In pull
request mode, noslop refuses `--base` and `--head` so the result uses the commits GitHub identifies.

Static analysis reads `git diff` and committed file contents. noslop uses both to decide which model
calls to make and can report static findings without calling a model. The merge pass can combine
duplicate model findings, and the first pull request review can run a design pass that sees the
findings the merge pass kept. The result records call failures and some gaps in review coverage.
[Review scope](review-scope.md) covers what a run reads and what the next run revisits.

## The review and posting processes

```mermaid
flowchart LR
    CLI[Review process] --> Git[Git diff in the local clone]
    CLI --> Lens[Lens and design calls in the detached head worktree]
    CLI --> Fix[Merge and fix calls in the temporary review directory]
    CLI -->|JSON result| Post[Separate posting process]
    CLI -->|Direct reporting| GH[GitHub API]
    Post --> GH
```

Lens and design calls run `codex exec` or `claude -p` in a temporary detached worktree at the
reviewed head. The merge pass and model fix checks run from the temporary review directory with the
evidence in their prompts. The pull request's base branch tip supplies review policy even when the
diff starts at an older merge base. [Review trust](review-trust.md) covers policy, model access, and
how noslop verifies a result before posting.

`noslop review --pr <number> --json` writes the `ReviewResult` to stdout. The result carries the
target, commits, config hash, and review outcomes, so `noslop verify <file>` and
`noslop post <file>` can run without a clone or model CLI. Posting verifies by default and requires
App credentials. An organisation can receive the same JSON through the `webhook` reporter and run
verification and posting in its own relay service. The relay can apply the organisation's merge
policy.

## Review records

The review process treats the worktree and call files as temporary. A separate local cache keeps an
index of the base commit's code for reuse. The cache uses the base commit and stack settings as the
key. The `json` reporter can save the full result to a file. With `--report sqlite,github`, the
SQLite reporter runs before the GitHub reporter, so a failed post can leave a record for a later
report. SQLite holds reviews, calls, findings, dropped findings, dispositions, and reports of
defects a review missed. GitHub keeps the comments, replies, summary, and check runs.
[Publishing reviews](publishing-reviews.md) covers how posting uses these records.

## The GitHub check

The GitHub reporter writes the `noslop` check on the head it reads from GitHub.
`noslop check --repo <owner/name> --pr <number>` recomputes the outcome from GitHub state, writes it
as the App, and records dispositions in SQLite. With `--read-only`, it reports the outcome without
writing and exits with status `1` if the check fails. Neither form calls a model. The check fails on
an open finding or an unreadable finding marker in the App's comments, and can pass before a review
covers the head. `noslop review --pr <number> --fixes-only` can judge proposed fixes without raising
new findings. [Finding dispositions](finding-dispositions.md) covers which replies count and how a
review confirms a fix.
