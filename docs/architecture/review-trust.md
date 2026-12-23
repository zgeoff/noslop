# Review trust

Noslop starts with the pull request's base branch when it loads review policy. It gives model
reviewers the proposed code as evidence and limits what they can do with their tools. By default,
noslop checks a saved result against GitHub before posting it as the App.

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

`noslop review --pr` takes the head and base from GitHub and rejects explicit `--base` and `--head`
arguments. It looks up `review.json` at the target branch tip because GitHub's base commit for the
pull request can be older than the tip. The merge base determines where the patch starts. A local
commit-range review loads policy from the range's base commit. The section that `vision` names comes
from the same commit.

Noslop layers the base configuration and its `extends` chain over built-in defaults, so a repository
can share policy and still supply its own rules. Noslop resolves `repo:` rule paths relative to the
reviewed repository, even for paths from shared configuration. If the repository has no
configuration, noslop uses the defaults. Noslop stops loading policy if the merged configuration is
invalid, a required input is missing or the inheritance chain contains a cycle. Missing `repo:`
rules and rule references can leave a review with fewer rules.

The reviewer takes the expected author of stored review comments from `github.app` or from the
authenticated App's identity. A token can grant read access. The reviewer accepts summaries and
finding markers only from the expected App login. If the configuration specifies an App, the
reviewer and the check refuse keys for a different App. The reviewer discards the loaded policy and
retries if the base branch name changes between its reads. It stops when repeated retargeting
prevents it from reading policy and pull request state for the same target.

## Access to the proposed code

Noslop reads the patch and file contents from Git. Lens calls look for specific kinds of defect.
They run in a temporary detached worktree at the reviewed head, as do the filter and design passes,
so the model can read surrounding code at the same revision as the patch. Before those calls, noslop
removes a path from the worktree if `git ls-files` lists it and `riskClasses.secrets.paths` matches
it. Noslop creates the worktree with Git hooks turned off, so the head can't supply a hook that runs
during the checkout. Git objects and evidence that noslop has already read from Git for the prompt
can still contain the removed files' contents.

Noslop also removes each entry at the worktree's root that the model CLI would load as its own
configuration, whether the entry is a folder, a file or a symlink. Each adapter lists its CLI's
entries. The Codex adapter lists `.codex` and `.agents`, and tells the model to read their files
from Git. The Claude adapter lists none, because its flags keep Claude Code from loading repository
settings.

Fix confirmation calls start from the review's temporary directory with their evidence in the
prompt.

Both adapters tell the model to treat repository instructions as material under review. Codex runs
in its read-only sandbox. Codex can run a command outside the sandbox when a command rule allows it,
so the adapter ignores all command rules, including the user's own, and turns off approvals. The
adapter disables automatic project instructions and turns off the MCP servers in the user's
configuration. The adapter refuses to start Codex if it cannot override a server name from that
configuration. The Claude adapter sets its tool list to `Read`, `Grep` and `Glob`, excludes user and
project settings and uses strict MCP configuration. Both adapters validate the model's output
against the call's schema. Noslop checks rule citations against loaded rules before accepting
findings that rely on a quote.

The executable keeps `NOSLOP_GITHUB_*` variables for its own use and removes them from the
environment that model subprocesses inherit. The filter leaves other inherited variables in place,
including `GH_TOKEN` and `GITHUB_TOKEN`.

## Verification before posting

`noslop verify` and `noslop post` with verification enabled require a versioned review result that
identifies a pull request. The verifier reads the pull request from GitHub, compares its head to the
result's `head` and recomputes `configHash` from the current base branch tip. The hash covers the
merged config and rules, including whether a rules source was missing. Noslop normalizes local rule
paths relative to the repository so the review and the verifier can agree across machines. An
unpinned shared configuration can change the hash even when the base branch tip stays the same.

The verifier reads policy through GitHub without a checkout. Both readers follow relative symlinks
within the repository, including links in a directory path. The local commit reader can resolve a
path outside the repository on disk. GitHub cannot supply that content, so the verifier treats the
source as missing. A missing required source stops verification. The hashes can differ if the local
reader includes an optional source that the verifier cannot read. If the verifier treats the
top-level `review.json` as missing, it hashes the defaults.

The verifier rejects a stale head, a different policy hash or an authenticated App that conflicts
with `github.app`. A match confirms that the result agrees with the head and policy the verifier
read. The result leaves open who ran the review, which patch base they used and whether the findings
are sound. Posting requires App credentials. `noslop post` compares the saved result with GitHub by
default. With `--no-verify`, it skips that comparison and still requires a valid result, a pull
request and an App. When `noslop review` calls the reporter directly, the reporter uses the result
from the same process without comparing it with GitHub.
