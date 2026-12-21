# 0017: Fix confirmation at the head

- Date: 2026-10-21
- Updated: 2026-11-17
- Decided by: the owner
- Status: decided

## Decision

noslop confirms fixes at the pull request head using the finding, current code and net patch.
Authors can add a commit SHA to `fixed`. noslop uses it as a hint when it resolves.

A review checks an unconfirmed `fixed` reply when its finding is absent. It uses a model for model
findings and reruns static checks for static findings. A failed lens or design call prevents fix
confirmation. A repeated finding reopens the finding and skips the fix check. With `--fixes-only`,
noslop checks fixes without running lenses or raising findings.

If code or diff needed for a model fix call exceeds the base branch config’s file limit, noslop
leaves the fix unjudged and the finding open. It reports the reason in `noslop findings --json` so
the relay can seek an owner override.

[The merge loop](0009-the-merge-loop.md) governs replies, including tracker-key deferrals.

## Why

The current head shows whether the fix holds through history changes. A model given truncated
evidence could confirm a fix it never saw.

## Rejected alternatives

| Option                            | Why not                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------- |
| Judge the named commit            | Rebases, squashes and restacks can rewrite, remove or move it.                              |
| Ignore the named commit           | When only the finding’s patch fits, the commit can show a fix in another file.              |
| Confirm by silence                | A review can skip the file, miss the finding after a failed call or predate the answer.     |
| Check fixes for repeated findings | The repeated finding shows the fix failed.                                                  |
| Drop `--fixes-only`               | Past a relay’s review cap, confirming a fix would require a review that can raise findings. |
