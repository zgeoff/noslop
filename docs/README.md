# noslop documentation

Read a guide to do a task, a runbook to follow a contributor or maintainer procedure, the
architecture docs to see how the code is built, and the decision records for each choice and its
reasons.

## Guides

- Install noslop and review a branch or pull request with [Set up a repo](guides/set-up-a-repo.md).
- Load rules or extend a shared config with [Add your own rules](guides/add-your-own-rules.md).
- Post local reviews through a relay and gate merges in CI with
  [Enforce a review with a relay](guides/enforce-a-review-with-a-relay.md).
- Follow [Answer a finding](guides/answer-a-finding.md) to reply and check whether noslop accepted
  your reply.

## Runbooks

- Use [Development](runbooks/development.md) to check a change before pushing.
- Use [Running the eval](runbooks/running-the-eval.md) to replay a labelled corpus and compare
  scores.

## Reference

- Use [the generated JSON Schema](reference/review.schema.json) to validate `review.json`.

## Architecture

- Start with [the overview](architecture/overview.md) to follow a Git change through review and the
  GitHub check.
- Read [Review trust](architecture/review-trust.md) to see which base branch supplies policy, what
  models can read and what noslop verifies before posting.
- Read [Review scope](architecture/review-scope.md) to see how noslop picks lenses and depth and
  which files it reviews on each run.
- Read [Finding dispositions](architecture/finding-dispositions.md) to see which replies and fix
  verdicts clear a finding.
- Read [Publishing reviews](architecture/publishing-reviews.md) for SQLite records, GitHub posting
  and retries, and what happens when you post a saved result.

## Decisions

- Read [Scope and your own rules](decisions/0001-scope-and-your-own-rules.md) to see why you supply
  the rules for agent-written code.
- Read [The pipeline](decisions/0002-the-pipeline.md) to see where static checks and lenses run.
- Read [What counts as a finding](decisions/0003-what-counts-as-a-finding.md) for the evidence,
  location and rule a finding needs.
- Read [Severity and verdicts](decisions/0004-severity-and-verdicts.md) to see how noslop grades
  severity and confidence.
- Read [The lens set](decisions/0005-the-lens-set.md) to see why each lens checks one concern.
- Read [Depth and models](decisions/0007-depth-and-models.md) for how noslop uses risk to choose
  depth and depth to set default model effort. See
  [Prompt coverage](architecture/review-scope.md#prompt-coverage) for how noslop splits the diff
  across calls.
- Read [The merge loop](decisions/0009-the-merge-loop.md) to see how comments and replies affect the
  merge check.
- Read [The reviewer config](decisions/0010-the-reviewer-config.md) to see how repos inherit policy.
- Read [Model adapters](decisions/0011-model-adapters.md) to see how noslop runs model CLIs.
- Read [The findings store](decisions/0012-the-findings-store.md) to see what noslop records and
  measures.
- Read [Reporters and disposition sources](decisions/0015-reporters.md) to see how noslop publishes
  results and reads replies.
- Read [The stack](decisions/0016-the-stack.md) for the libraries noslop builds on.
- Read [Fix confirmation at the head](decisions/0017-fix-confirmation-at-the-head.md) to see where
  noslop checks fixes and how it identifies each review.
