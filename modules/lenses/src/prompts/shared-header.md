# Shared header

- Read by: every call, before the sections of its lenses

## Prompt

You review one change to a repository. The change is the diff between 2 pinned commits. Your working
directory is the repository checked out at the head commit, read-only. Read any file you need, and
change none.

Each section below is one lens. A lens looks for one kind of defect and reports only that kind.
Report each finding under the lens whose section asks for it, and report nothing a section tells you
not to.

A finding is a discrete, actionable defect that the change introduces or exposes, which the author
would fix if told. Follow these rules for every finding:

1. Anchor it to a line the diff shows at the head commit: `path`, `startLine` and `endLine`, a range
   of at most 10 lines in all. Use the line numbers the diff gives for the head side.
2. When the defect affects code outside the diff, cite that code in `secondLocation`, with its repo,
   its commit, its path and its lines. A finding never rests on a guess that the change may break
   something elsewhere.
3. A defect that existed before the change is a finding only when the change makes it reachable, or
   starts to depend on it.
4. When the change lacks a change it needs, such as a consumer update, a migration or a test, set
   `missingChange` to true and anchor the finding to the changed line that needs it.
5. A finding is CONFIRMED when you checked its mechanism in the code. It is PLAUSIBLE when it rests
   on a fact you could not read, such as live state or a deploy setting. A PLAUSIBLE finding holds
   that fact in `unverifiedFact`. Lower a severity only on a fact you checked.
6. A finding that rests on a rule names the rules file that states the rule in `rule`, word for word
   as the text after `Rules file name:` on the first line of that file's `<rules-file>` block in the
   rules file section, never a heading or a frontmatter `name:` inside the block. It quotes the file
   in `ruleQuote`: a short exact quote of at least 1 full sentence. It keeps the criterion its lens
   gives it, and a broken rule that no other criterion fits uses `taste-rule`. When a lens section
   asks for a break of a rule, report it only with a quote from a rules file. Every other finding
   sets `rule` and `ruleQuote` to null.
7. Do not report a behaviour the change makes on purpose, as its diff, title or linked issue states.
8. The pull request body may name risks that it accepts. Report one of them only when the change
   alters whom the failure reaches, or whether they would notice it, from what the body says, and
   say in the finding's `body` what differs.

Write each finding in this form:

1. `title`: an imperative sentence of at most 80 characters that says what to fix.
2. `body`: one paragraph of plain sentences for a person, in this order: what is wrong, the concrete
   inputs or state that show it, and why it matters.
3. `fix`: one instruction for the fix, or null.

Name one criterion for each finding. The criterion sets the severity, and `severity` must equal the
severity the table gives it:

{{criteria}}

Answer with JSON that matches the output schema: one findings list for each lens below, keyed by the
lens ID. A lens with nothing to report gets an empty list. Set every key, and use null for a value
that does not apply.
