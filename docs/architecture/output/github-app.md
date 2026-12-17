# The GitHub App

noslop posts on a pull request as its own GitHub App and sets a check run named `noslop`. For each
review, the GitHub adapter posts one pull request review with an inline comment per new finding,
folds a large class of like findings into one comment, writes one summary comment, and sets the
check run. The check passes when no finding is open, meaning each finding holds a valid disposition
that the author gives as a typed reply, and noslop can read each finding comment, as
[the check run](#the-check-run) says. noslop never decides the merge. The repo decides it in one of
two ways: a branch rule that requires the check, or a relay. A relay is a service the repo's org
runs, which reads the findings and applies its own rules, as
[enforce a review with a relay](../../guides/enforce-a-review-with-a-relay.md) describes. Every
piece of state the App keeps lives in hidden markers inside its own comments, so each run reads the
pull request's state back from GitHub and needs no database for it. A review that also lists the
`sqlite` reporter reads the store only to post findings that an earlier post lost, as step 4 of
[what a review posts](#what-a-review-posts) says. [0009](../../decisions/0009-the-merge-loop.md)
records the merge loop.

A review reaches the pull request when a caller runs
`noslop review --pr <number> --repo <owner/name> --report github` with the App's keys in the
environment. The check run changes again only when `noslop review`, `noslop check` or `noslop post`
runs, or a relay calls the `post` entry of `@noslop/cli`. noslop runs no server, so a push or a
reply changes nothing on the pull request until the caller runs one of those commands. The caller
decides when each runs, such as a review on each push and a check after each reply.

[Reporters](./reporters.md) covers the order the reporters run in, and [the CLI](./cli.md) covers
the commands. [Re-review and fix confirmation](./re-review.md) covers what a later review reads, how
a fix gets confirmed, and the net-change key.

## The App's keys

The CLI reads the App's id, private key and installation id from `NOSLOP_GITHUB_APP_ID`,
`NOSLOP_GITHUB_APP_PRIVATE_KEY` and `NOSLOP_GITHUB_APP_INSTALLATION_ID`, and refuses to start a
command when only some of them are set. The CLI removes every `NOSLOP_GITHUB_` variable from its
process environment before it spawns a model CLI or git, so the reviewed repo's code never sees the
keys through those processes.

Bun runs a preload that the working directory's `bunfig.toml` names before the CLI's own code
starts, so a reviewed repo's preload can read the keys when the CLI runs inside its clone. A caller
that holds the App's keys therefore starts the CLI with `bun --config=<bunfig_path>`, where
`<bunfig_path>` is a Bun config outside the reviewed repo, such as an empty file. Bun then reads
that config in place of the repo's, and no preload of the repo runs.

## What a review posts

The `github` reporter needs a pull request, and it reads the pull request's state from GitHub before
it posts anything.

1. It posts one pull request review at the reviewed head, which is the commit the review ran
   against, with one inline comment per new finding at the finding's anchor, except for the classes
   that step 2 folds into one comment. A finding is new when no finding comment holds its id and the
   summary marker lists no issue filed for it by an older release, so a finding that a re-review
   reports again keeps its first thread. A finding that matches one answered `not-a-defect` posts no
   comment, because the review drops it before the post, under
   [findings answered not-a-defect](../review/findings.md#findings-answered-not-a-defect). Each
   comment opens with the severity, the lens and the title, then the body, the fact a PLAUSIBLE
   finding rests on and the fix. The accepted disposition forms and the finding id with its lens,
   criterion and rule sit in collapsed blocks, so a person reads the finding first. The finding
   marker comes last.
2. A class of new findings that share a lens, a rule or criterion, and a title once the file's name
   is left out posts as one comment when it holds enough findings, because GitHub's secondary limits
   refuse a review that creates hundreds of comments. The comment sits at the first finding's anchor
   and lists the anchor and id of each other finding in a collapsed block. Its marker holds the
   folded findings, and each of them gets a thread of its own that shares the comment's replies. A
   reply whose first line is a disposition answers them all, and a reply of one line per finding
   answers each on its own, as [Dispositions](#dispositions) describes. The check counts each
   finding, and a fix check runs for each. The reporter strikes the comment through only once every
   fix it holds is confirmed. A class whose comment would pass GitHub's length limit splits into
   more comments.
3. When GitHub refuses the review because a line sits outside the diff, the reporter posts each
   comment on its own. A finding GitHub still refuses goes into an issue comment on the pull request
   that names its anchor. A person answers it with an issue comment that starts with the finding's
   id.
4. When the review's reporters include `sqlite`, the reporter reads the findings that earlier
   reviews of the pull request recorded in the store. It posts each one that no finding comment or
   finding of this review holds, such as a finding of a review whose own post failed after the store
   kept it. Each goes into an issue comment that holds the commit the finding sits at. A person
   answers it with an issue comment that starts with its id. While a finding comment holds a marker
   the reporter cannot read, it posts none of them, because it cannot tell which finding that
   comment holds.
5. It edits the comment of each finding whose fix the review confirms: it strikes the heading
   through, names the commit the answer gives or the head for a bare `fixed`, and collapses the
   comment as posted under them, with the marker kept byte for byte. When a later review no longer
   confirms the fix, the reporter restores the comment as posted. The reporter resolves the review
   thread of each struck comment that the App started, on every review, so a repo that requires
   resolved threads before a merge accepts a confirmed fix. It resolves a thread only after the edit
   that strikes its comment, so a failed edit leaves the thread open. When it restores a comment, it
   unresolves that thread first. When GitHub fails the unresolve for any reason but a refused
   permission, the reporter keeps the comment struck, so the next review tries the restore again.
   The reporter leaves alone every thread a person started, even one that quotes a finding's marker.
   When the App lacks the Contents write permission, GitHub refuses the resolve, and the reporter
   logs a warning, leaves the thread open, and goes on to the summary and the check.
6. It writes the summary comment, which it creates on the first review and edits in place after
   that. The summary opens with the count of the findings this review reports and a risk level: high
   with any P1 or risk-class finding, medium with any P2, and low otherwise. A review with a failed
   call says it is partial, and the summary names the first files that no call read, with their
   reasons, and counts the rest, so the comment stays under GitHub's length limit. On a re-review
   the summary lists whether each `fixed` finding is fixed, and its headline says all findings are
   fixed only when every finding an earlier review posted holds a confirmed fix. A table links each
   finding to its comment, and the reviewed head and base, the depth, the lenses, a special change
   and each failed call sit in a collapsed block.
7. It sets the check run.

The reporter sends a write again when GitHub refuses it with a rate limit, because GitHub asks for a
wait and a refused write saves nothing. It waits as long as the answer's `retry-after` header gives,
or until the reset of a spent primary limit, by the clock in the answer's date. With neither, it
waits a minute that doubles on each refusal. A primary limit whose reset lies further off than that
longest wait fails the post at once.

The reporter sends the summary write, each edit of a finding comment, and the check run again on a
server error too, after a wait that doubles each time and starts at the spacing GitHub asks for
between writes. A write that creates a finding comment or a reply gets no retry on a server error,
because a write that GitHub saved before it failed would post a second one. Once the waits run out,
the post fails with an error that says which write failed, so the review reports a failed reporter.
The reporter waits that spacing between the comments it creates one at a time, so a burst of them
meets no secondary limit.

## State in markers

Each comment the App posts ends with a hidden HTML comment that holds its kind and its state as
JSON, with every `<` and `>` escaped, so no title or reason can end the marker early or start
another. The adapter reads only the marker that ends a comment, because the text before it holds
titles and file paths that the change controls, and it escapes the markup in each folded file path.

A finding marker holds what the check needs to judge a disposition without the review result: the
id, title, file, lens, severity, risk class, and whether the change wrote the code, with the id,
title, file, lines, risk class, authorship, description and fix of each finding the comment folds,
so the fix check of a folded finding reads its own description. The summary marker holds the
reviewed head, the ids that review reported, its count of failed calls, the confirmed fixes, the
fixes no fix check could judge with each reason, the id of each review result the reporter posted,
and when the latest of those reviews started. It also holds the
[net-change keys](./re-review.md#the-net-change-key), and a marker an older release wrote can list
the findings that release filed as issues. A retried post of an older review, such as one that
failed at the summary write, leaves the summary in place and only sets the check again. A forms
marker, on the App's answer to a free-text reply, holds the id of the reply it answered.

Only a comment by the App's own login holds state. The adapter reads that login from GitHub's
endpoint for the authenticated App when it connects, and treats a comment by anyone else, other bots
included, as a reply, because anyone can paste a marker into a comment. A finding comment of the App
whose marker noslop cannot read fails the check, so a damaged marker never drops a finding from the
gate.

A review on a developer's machine runs without the App's keys. The connection then reads GitHub with
`GH_TOKEN`, or with `GITHUB_TOKEN` when `GH_TOKEN` is unset, and anonymously when neither is set.
The token decides which private repos the review reaches. Such a connection learns the App's login
from the `github.app` key of the config instead: it trusts a comment by `<slug>[bot]`, so a
developer's review runs as a delta, drops a finding answered `not-a-defect`, and confirms a fix, as
the App's review does. A review of a pull request loads that config from the base branch before it
reads any comment, so a pull request cannot name its own App. With the App's keys present, the CLI
refuses a `github.app` slug that names another App, since the App's own comments would then hold no
state. For the same reason, `verify` and `post` refuse a result when the base branch's slug names
another App than the keys. A connection without the App's keys never posts: the GitHub reporter and
`post` refuse it, because a comment under the token's login holds no state for a later review.

## Dispositions

A disposition is the typed answer to a finding: `fixed`, `not-a-defect`, `deferred` or
`accepted-risk`. The author answers a finding in its thread, or in an issue comment that starts with
its id for a finding outside the diff. The reply's first line is the disposition, and the finding's
latest disposition counts:

```text
fixed 1a2b3c4
not-a-defect the caller already holds the lock
deferred #123
accepted-risk single-tenant deploy; no shared rows
```

A line whose first word is `fixed` answers as fixed, whatever follows the word. When a sha of 7 to
40 lowercase hex characters comes straight after it, the disposition keeps that sha alone, so
`fixed 1a2b3c4 and 5d6e7f8.` names `1a2b3c4`. The disposition drops any other text, such as the note
in `fixed the loop`. A colon, a comma or a full stop may follow any kind.

A reply to a comment that folds several findings gives each finding the disposition on its first
line, or answers each finding on its own line. In the second form, each of the reply's first lines
holds a finding's id, a space and a disposition, and the first line without an id ends the answers:

```text
7d3f1a2b9c4e5f60 fixed 1a2b3c4
c58e2b7a1f0d4936 not-a-defect the loop starts at the first item

The caller sorts the list before the loop runs.
```

In a reply of two or more lines, a finding that the lines leave out takes no disposition from that
reply. When one of the lines holds no disposition, the whole reply holds none. An issue comment that
holds a single line of this form answers every finding of the comment that holds the line's id,
because an issue comment with one id and one disposition is the form a finding outside the diff
takes. Two or more lines answer each finding on its own.

A reply in any other form is no disposition. Each time noslop sets the check, it answers each such
reply once with the accepted forms, and the forms marker stops a later run answering it again. Each
kind is valid under its own rule:

- `fixed`, or `fixed <commit>` with the sha as a hint, is valid once a fix check judged the finding
  fixed, and no later review reports the finding again. A later push leaves it valid, with one
  exception: a `fixed <commit>` answer whose commit the pull request's head holds and the latest
  review's head does not stays invalid until a fix check confirms it, and the check names the commit
  that no fix check has read. A `fixed` answer whose fix the latest fix check could not judge stays
  invalid, and the check gives the reason the fix check could not judge it.
- `not-a-defect <reason>` is valid with any reason.
- `deferred <issue>` is valid when the change did not write the code, the finding is no P1, security
  or risk-class finding, and the issue exists. The issue is `#<number>` in the same repo,
  `<owner>/<repo>#<number>`, or an issue URL, which the check looks up on GitHub. A value that is
  none of these can be a key of another tracker that a pattern in the base config's `issueKeys`
  matches, such as `ABC-41` under `^ABC-\d+$`. noslop takes such a key as an existing issue, with no
  lookup, because it holds no tracker code. Each check reads the patterns from the config at the tip
  of the pull request's current base branch, and stops with an error and sets no check run when the
  base branch moves while it reads them, so a retarget never lends one branch's patterns to another.
- `accepted-risk <reason>` is valid when the author has admin permission on the repo.

A finding in code the change wrote takes `fixed`, `not-a-defect` or `accepted-risk`, because the
pull request fixes the code it wrote, so `deferred` is never valid for it.

## The check run

The check passes when both of these hold, and fails otherwise:

- Every finding comment of the App holds a marker noslop can read, because noslop cannot tell
  whether the finding in a damaged marker is open.
- Every finding, P3 included, holds a valid disposition under [dispositions](#dispositions).

The check reads only the findings and their dispositions. It passes at a head that no review read,
and after a review with a failed call or a failed reporter. A relay that needs a review of the
current head or green CI checks each of those itself.

noslop writes the first problem as the check's title, and lists each open finding with its reason in
the check's text. The `github` reporter sets the check after each review, and
`noslop check --pr <number> --repo <owner/name>` sets it again from what GitHub holds, with no new
review. Without `--read-only`, the command exits 0 whatever the check concludes, because a failing
check is an answer, not an error. Under `--read-only` it sets no check run and exits 1 unless the
check passes, as [checking read-only](./cli.md#checking-read-only) describes.
