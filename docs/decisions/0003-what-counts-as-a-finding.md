# 0003: What counts as a finding

- Date: 2026-10-17
- Updated: 2026-10-20
- Decided by: the owner
- Status: decided

## Decision

Report only discrete, actionable defects the author would fix if told. The change must introduce
the defect, make it reachable, or start to depend on it. Exclude intentional changes and defects
that depend on unstated assumptions.

Reviewers can read beyond the diff, including consumer code, deployment facts, and design records.
Anchor every finding to a line in the diff. When a change is missing, anchor the finding to the
changed line that needs it. Cite affected code outside the diff separately by path and line at a
pinned commit. Report a break outside the diff only when you have evidence for it. Use
`CONFIRMED` or `PLAUSIBLE` for each verdict under the
[severity and verdict rules](0004-severity-and-verdicts.md).

If a finding rests on a rule, name the rules file and quote the rule word for word. This applies to
every criterion. Drop the finding if the file lacks that quote. Every taste finding requires a
rule. Lens prompts apply only the rules in rules files.

## Why

- Reviewers need context such as a consumer in another repo, a pinned version, or a deployment limit
  to spot some defects. Readers can verify claims about code outside the diff at the cited commit.
- An anchor in the diff shows which change made the defect the author's responsibility.
- Readers use the exact quote to verify taste findings, and noslop uses it to reject invented rules.
- Coding agents know the rules before the first review when they read the same rules as reviewers.
  Rules kept in a lens prompt reach the coding agent one finding at a time.

## Rejected alternatives

| Option                           | Why not                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| Review only the diff             | Reviewers miss defects that need outside context.                                     |
| Report every pre-existing defect | Unrelated defects make it harder to find the ones caused by the change.               |
| Cite taste rules by heading      | Renamed headings break citations, and rules written in plain prose can lack headings. |
