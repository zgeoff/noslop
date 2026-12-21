# 0010: Config inheritance and trusted review policy

- Date: 2026-10-17
- Updated: 2026-10-21
- Decided by: the owner
- Status: decided

## Decision

Repos start with built-in defaults and can name a shared parent config.
Repos can add rules and synced file patterns to the lists they inherit.
They replace other lists as a whole.

Noslop takes config and rules for pull requests from the base branch tip.
Local reviews use the starting commit. Maintainers can try config changes in
the working tree.

By default, noslop makes generic lenses and shared risk classes available and
uses Codex. Repos supply taste rules and can set stack patterns, risk classes and
their required lenses, call grouping, and model and effort per lens.

Noslop loads each rule file and reference in full. Shared config can
point to each repo's own rules. A review includes a reference only when the
change touches a path the reference covers. Taste findings quote the rule they cite.

## Why

- Naming the parent shows where settings come from. Fixed merge rules make
  inheritance predictable and preserve shared rules when repos add their own.
- Pull requests cannot weaken their own reviews. Review and verification both
  use the current tip of the base branch.
- Risk classes guide both review depth and lens routing.
- Renaming a heading leaves the rule in effect. Quotes tie findings to the rule's words.

## Rejected alternatives

| Option | Why it was dropped |
| --- | --- |
| Find the parent by naming convention. | Readers would have to know the convention to find the parent. |
| Let repos write detector plugins. | Stack patterns cover the detectors without a plugin API. |
| Use the pull request's starting commit for review policy. | Verification could reject a valid review after a policy change on the base branch. |
| Split rules by heading and let repos skip headings. | Renaming a heading could change which rules apply. |
| Pick the adapter from the installed tools. | The same config could choose a different adapter on another machine. |
