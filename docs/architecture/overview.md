# From a Git change to a review

noslop turns a change between two commits into one review result. The review can use the repository's rules and run on a developer's machine or an unattended runner. The result can go to GitHub from the review process or pass to a separate posting process that holds the GitHub App credentials. The GitHub check evaluates findings, so a repository can decide separately what review coverage it requires for a merge.

```mermaid
flowchart LR
    Git[Git commits] --> Static[Static analysis]
    Static --> Review[Review passes]
    Review --> Result[Review result]
    Result --> Report[GitHub reporter]
    Result --> Post["noslop post"] --> Report
    Report --> State[Pull request comments and replies]
    State --> Check[GitHub check]
```

A finding is a reported problem in the change or one the change exposes. A lens reviews one concern, such as correctness. A disposition is a typed answer parsed from a reply to a finding.

## The commits under review

`noslop review` compares committed trees in a local clone, so staged and unstaged edits are outside the diff. The local form defaults `--head` to `HEAD` and `--base` to that head's merge base with the first usable ref among `origin/HEAD`, `main`, and `master`. `noslop review --pr <number>` tries to fetch GitHub's commits through `origin` and uses the pull request's merge base and head as the diff endpoints. It refuses `--base` and `--head` in pull request mode, so the result stays tied to the commits GitHub identifies.

Static analysis reads `git diff` and committed file contents, so the same evidence can route model calls and yield findings without a model call. The merge pass can combine duplicate model findings, and the first pull request review can run a design pass that sees the findings the merge pass kept. The result records call failures and some gaps in review coverage. [Review scope](review-scope.md) covers what a run reads and what the next run revisits.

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

Lens and design calls run `codex exec` or `claude -p` in a temporary detached worktree at the reviewed head. The merge pass and model fix checks run from the temporary review directory and get their evidence in the prompt. The pull request's base branch tip supplies review policy even when the diff starts at an older merge base. [Review trust](review-trust.md) covers policy, model access, and verification across the posting boundary.

`noslop review --pr <number> --json` writes the `ReviewResult` to stdout. The result carries the target, commits, config hash, and review outcomes, so `noslop verify <file>` and `noslop post <file>` can run without a clone or model CLI. Posting verifies by default and requires App credentials. An organisation can receive the same JSON through the `webhook` reporter and host verification and posting in its own relay, a service that can apply its merge policy.

## Review records

The review process treats the worktree and call files as temporary. A separate local cache keeps a reusable index of base code, keyed by the base commit and stack settings. The `json` reporter can save the full result to a file. With `--report sqlite,github`, the SQLite reporter runs before the GitHub reporter, so a failed post can leave a record for a later report. SQLite holds reviews, calls, findings, dropped findings, dispositions, and reports of defects a review missed. GitHub keeps the comments, replies, summary, and check runs. [Publishing reviews](publishing-reviews.md) covers how posting uses these records.

## The GitHub check

The GitHub reporter writes the `noslop` check on the head it reads from GitHub. `noslop check --repo <owner/name> --pr <number>` recomputes the outcome from GitHub state, writes it as the App, and records dispositions in SQLite. With `--read-only`, it reports the outcome without writing and exits with status `1` if the check fails. Neither form calls a model. The check fails on an open finding or an unreadable finding marker in the App's comments, and can pass on a head a review has yet to cover. `noslop review --pr <number> --fixes-only` can judge proposed fixes without raising new findings. [Finding dispositions](finding-dispositions.md) covers which replies count and how a review confirms a fix.
