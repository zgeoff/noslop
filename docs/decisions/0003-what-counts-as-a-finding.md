# 0003: What counts as a finding

- Date: 2026-10-17
- Updated: 2026-10-20
- Decided by: the owner
- Status: decided

## Decision

Report only discrete, actionable defects the author would fix if told. Skip intentional changes and
defects that rest on unstated assumptions. A defect qualifies only if the change introduces it,
makes it reachable, or starts to depend on it.

Reviewers can read beyond the diff, including consumer code, deployment facts, and design records.
Anchor every finding to a line in the diff. When a change is missing, anchor the finding to the
changed line that requires it. Report a break outside the diff only with evidence. Cite affected
code outside the diff separately by path and line at a pinned commit. Assign each finding a verdict
of `CONFIRMED` or `PLAUSIBLE` using the [severity and verdict rules](0004-severity-and-verdicts.md).

Report a taste finding only when a rule supports it. For any finding based on a rule, name the rules
file and quote the rule word for word. Drop the finding if the file lacks the quote. Record the file
and the nearest heading above the verified quote to identify the rule. Lens prompts apply only rules
from rules files.

## Why

- Reviewers need context such as a consumer in another repo, a pinned version, or a deployment limit
  to spot some defects. Readers can verify claims about code outside the diff at the cited commit.
- An anchor in the diff shows which change made the defect the author's responsibility.
- Readers use the exact quote to verify taste findings, and noslop uses it to reject invented rules.
- Coding agents know the rules before the first review when they read the same rules as reviewers.
  Coding agents learn rules kept in a lens prompt one finding at a time.

## Rejected alternatives

| Option                           | Why not                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| Review only the diff             | Reviewers miss defects that need outside context.                                     |
| Report every pre-existing defect | Unrelated defects make it harder to find the ones caused by the change.               |
| Cite taste rules by heading      | Renamed headings break citations, and rules written in plain prose can lack headings. |
