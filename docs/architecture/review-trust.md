# Review trust

Noslop starts loading review policy from the pull request's base branch. It gives model reviewers
the proposed code as evidence and limits what their tools can do with it. When posting a saved
result, noslop checks the result against GitHub by default before it writes as the App.

```mermaid
flowchart LR
    Base[Base branch tip] -->|Policy| Review[Review]
    Head[Pull request head] -->|Evidence| Review
    Review -->|Saved review result| Verify[Verifier]
    Base -->|Policy read again| Verify
    Head -->|Head read again| Verify
    Verify -->|Accepted result| Post[GitHub reporter]
```

The base branch is the branch the pull request targets. The head is the commit it proposes.
[Publishing reviews](./publishing-reviews.md) covers the GitHub reporter's work after the handoff.

## Review policy

`noslop review --pr` takes the head and base from GitHub and rejects explicit `--base` and
`--head` arguments. It looks up `review.json` at the target branch tip because GitHub's base
commit for the pull request can lag behind it. The merge base determines where the patch starts.
A local commit-range review loads policy from the range's base commit.

Noslop layers the base configuration and its `extends` chain over built-in defaults, so a
repository can share policy and still supply its own rules. A `repo:` rule path resolves relative
to the reviewed repository even when a shared parent names it. Missing repository configuration
falls back to defaults. An invalid merged configuration, a missing required input or a cycle in
the inheritance chain stops the load. Missing `repo:` rules and rule references can leave a
review with fewer rules.

The reviewer takes the expected author of stored review comments from `github.app` or from the
authenticated App's identity. A token can grant read access, but the reviewer accepts summaries
and finding markers only from the expected App login. When the config names an App, the reviewer
refuses keys for a different App. The reviewer discards the loaded policy and retries if the
base branch name changes between its reads. It stops when repeated retargeting prevents it from
reading policy and pull request state for the same target.

## Access to the proposed code

Noslop reads the patch and file contents from Git. Lens calls, which look for specific
kinds of defect, and the design pass run in a temporary detached worktree at the reviewed head.
The model can then read surrounding code at the same revision as the patch. Noslop removes
paths that `git ls-files` lists and `riskClasses.secrets.paths` matches from that worktree
before those calls. Git objects and prompt evidence already read from Git can still contain that
content. Merge and fix confirmation calls start from the review's temporary directory with their
evidence in the prompt.

Both adapters tell the model to treat repository instructions as material under review. Codex
runs with its read-only sandbox, disables automatic project instructions and turns off the MCP
servers the adapter reads from user and repository configuration. The adapter refuses to start
Codex if it reads a server name it cannot override. The Claude adapter sets its tool list to
`Read`, `Grep` and `Glob`, excludes user and project settings and uses strict MCP configuration.
Both adapters validate the model's output against the call's schema. Noslop checks rule citations
against loaded rules before accepting findings that rely on a quote.

The executable keeps `NOSLOP_GITHUB_*` variables in its own context and removes them from the
process environment inherited by model subprocesses. Other inherited variables, including
`GH_TOKEN` and `GITHUB_TOKEN`, fall outside that credential filter.

## Verification before posting

`noslop verify` and the default `noslop post` path require a versioned review result that names
a pull request. The verifier reads that pull request from GitHub, compares its head to the
result's `head` and rebuilds `configHash` from the current base branch tip. The hash covers the
merged config and rules, including whether a rules source was missing. Noslop normalizes local
rule paths relative to the repository so the review and the verifier can agree across machines.
An unpinned shared config can change the hash even when the base branch tip stays put.

The verifier reads policy through GitHub without a checkout. Both readers follow relative
symlinks within the repository, including links in a directory path. The local commit reader can
resolve a path outside the repository on disk. GitHub cannot supply that content, so the verifier
treats the source as missing. A missing required source stops verification, and an optional
source read locally can produce a hash mismatch.

The verifier rejects a stale head, a different policy hash or an authenticated App that conflicts
with `github.app`. A match establishes agreement with the head and policy the verifier read. The
result carries no proof of who ran the review, which patch base they used or whether the findings
are sound. Posting requires App credentials. The separate posting path checks by default, with
`--no-verify` skipping the GitHub comparison while still requiring a valid result, a pull request
and an App. The reporter called directly by `noslop review` uses the in-process result without
that comparison.
