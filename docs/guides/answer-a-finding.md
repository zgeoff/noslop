# Answer a finding

Every finding noslop posts on a pull request needs an answer before the `noslop` check passes. You
answer a finding with a reply whose first line is a disposition: a kind, then a space and a value. A
`fixed` needs no value: you can leave it bare, name the commit, or write any note after it. You can
put a colon after any kind. noslop judges each disposition against its rule, and the check passes
once every finding holds a valid one. Read [the GitHub App](../architecture/output/github-app.md)
for those rules and the check, and [0009](../decisions/0009-the-merge-loop.md) for why the merge
works this way.

## Write the reply

1. Find the finding's comment. Most findings sit inline on the diff, at the lines they are about. A
   finding on a line outside the diff sits in an issue comment on the pull request, with its file
   and lines.
2. Expand the comment's collapsed block to see the accepted forms and the finding's id, a
   16-character hex string.
3. Reply with the disposition on the first line. You can explain more on the lines below it:

   ```text
   not-a-defect the caller already holds the lock

   Both callers take the lock in withStock before they reach this line.
   ```

   For a finding in an issue comment, write a new issue comment on the pull request that starts with
   the finding's id, then the disposition:

   ```text
   4f0c2a9e1b7d3c58 not-a-defect the caller already holds the lock
   ```

4. Wait for the check to update. The check changes when `noslop check` or the next review runs, and
   your repo's automation decides when that is, such as after each reply.

The finding's latest disposition counts, so to change your answer, reply again. A reply in any other
form is no disposition. noslop answers it once with the accepted forms, and the finding stays open.

## Answer the findings of a folded comment apart

A comment that lists the anchors and ids of more places holds a finding for each of them, and a
reply whose first line is a disposition gives every one of them that answer. To give them different
answers, such as when one of them is wrong:

1. Expand the comment's collapsed blocks to find each finding's id: the comment's own id sits under
   Details, and the id of each other place sits beside its anchor.
2. Start the reply with one line per finding: its id, a space, and its disposition. You can explain
   more below a blank line:

   ```text
   7d3f1a2b9c4e5f60 fixed 1a2b3c4
   c58e2b7a1f0d4936 not-a-defect the loop starts at the first item
   e1a94c0b7f2d6853 fixed 1a2b3c4

   The caller sorts the list before the loop runs.
   ```

   For a folded issue comment, write a new issue comment on the pull request with the same lines.
   Write two lines or more there, because a single line answers every finding of the comment.

3. Wait for the check to update. In a reply of two lines or more, each finding takes the disposition
   on its own line, and a finding you leave out stays open.

When one of the lines holds no disposition, noslop answers the reply once with the accepted forms,
and the reply answers none of the findings on its lines.

## The four kinds

| Kind            | Value          | Means                                  | Valid when                                                                  |
| --------------- | -------------- | -------------------------------------- | --------------------------------------------------------------------------- |
| `fixed`         | a sha, or none | the head no longer holds the defect    | a fix check confirms it                                                     |
| `not-a-defect`  | a reason       | the finding is wrong                   | always                                                                      |
| `deferred`      | an issue       | real, but it waits for a tracked issue | the issue exists, under [the limits below](#which-kinds-a-finding-can-take) |
| `accepted-risk` | a reason       | real, and you accept it                | the author has admin permission on the repo                                 |

A `fixed` reply may end at the word, or name a sha of 7 to 40 lowercase hex characters as a hint.
Text after the sha is allowed once a space or a punctuation mark ends the sha, so `fixed 1a2b3c4.`
and `fixed 1a2b3c4 and 5d6e7f8` both name `1a2b3c4`, the first sha. A `fixed` reply with any other
text after the word, such as `fixed the loop`, is no disposition. A fix check judges the finding at
the head whatever the sha names, so after a rebase or a squash you need not reply again. The issue
of a `deferred` reply is `#<number>` in the same repo, `<owner>/<repo>#<number>`, an issue URL, or a
key of another tracker that a pattern in the config's `issueKeys` matches, such as `ABC-41` under
`^ABC-\d+$`.

## Which kinds a finding can take

A finding on a line the pull request wrote takes `fixed`, `not-a-defect` or `accepted-risk`. It
never takes `deferred`, because a pull request does not defer its own defect to later work. A
`deferred` reply on it leaves the finding open, and the check run gives the reason
`the change wrote this code, so it takes fixed, not-a-defect or accepted-risk`.

A finding on code the pull request did not write can take `deferred` too. A file that the base
branch's config lists in `synced` counts as code the pull request did not write, even when the pull
request adds it, because its fix belongs in the repo that the file is synced from.

These findings never take `deferred`, whatever code they sit in:

- a P1 finding;
- a security finding;
- a finding in a path the config marks as a risk class.

A `deferred` reply on one of them leaves the finding open, and noslop lists the reason in the check
run.

`accepted-risk` from someone without admin permission on the repo leaves the finding open, with the
reason `only a repo admin gives accepted-risk`.

## Answer with a fix

A `fixed` reply counts once a fix check judges the finding fixed, and a later push leaves it counted
unless a later review reports the finding again. For a finding of a model lens, the fix check is a
fix call: one small model call on the finding. For a finding of the static stage, the fix check runs
the static stage again over the whole pull request, with no model call. A review runs a fix check
for each `fixed` reply present when it runs, so post the reply before the push that carries the fix:

1. Commit the fix on the branch.
2. Reply `fixed`, or `fixed <sha>` with that commit's sha as a hint.
3. Push the branch. The next review reads the files whose patch the push changed and runs the fix
   check.
4. Expect the finding's comment to show its heading struck through, and the check to stop listing
   the finding.

The fix may sit in any file of the pull request, such as a test beside the finding's file. You need
not touch the finding's file to name it. The fix check reads the pull request's title and body as
they stand, so for a finding about the description, edit the description and reply `fixed`.

noslop lists one of these reasons in the check run when no fix check has judged your reply yet,
because the last review ran before you posted the reply or pushed the fix:

- `no fix check has confirmed the fix yet`, for a bare `fixed`;
- `no fix check has confirmed the commit <sha> yet`, for a `fixed <sha>` reply;
- `no fix check has read the commit <sha> yet`, for a fix commit pushed after the last review.

For each of these, ask whoever runs the App to run the fix checks with the App's credentials in the
environment: `noslop review --pr <number> --fixes-only --report github`. When the reason is
`the re-review still finds it`, the review reported the finding again or the fix check judged it not
fixed: fix it again, or answer with another kind.

## Read the check

The check passes when no finding is open. noslop writes the first problem as the check's title, and
in the check's text it lists each open finding with its id, its title and the reason. noslop sets
the check from the findings and their dispositions alone.

Each check run belongs to one commit. After a push or a rebase, the new head has no `noslop` check
run until the next review or `noslop check` sets one. That check reads only the findings and their
dispositions, so it can pass at a commit that no review has read yet. A new finding in that commit
shows when the next review ends. Read
[the check run](../architecture/output/github-app.md#the-check-run) for every condition.
