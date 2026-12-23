# Review scope

noslop reviews the net change in a pull request. Before a regular review calls a model, noslop uses
static evidence to choose the review depth and lenses. A lens call can leave out files that exceed
the prompt limits. With per-file keys, noslop compares patches with those from the last clean lens
review and skips rereading the change when a new commit leaves those patches unchanged.

```mermaid
flowchart LR
    A["Current pull request patches"] --> B["File selection"]
    S["GitHub summary"] --> B
    B --> C["Static evidence"]
    C --> D["Lens calls"]
    D --> F["Filter call"]
    F --> E["Review result"]
    E -->|Publish| S
```

A lens checks one aspect of the change, such as correctness. The net change is the diff from the
pull request's merge base to its head. A clean lens review is a regular review whose result lists no
failed calls. It can still report findings or leave files out.

For how noslop posts results to GitHub, see [publishing reviews](./publishing-reviews.md). For how
noslop handles replies and confirms fixes, see [finding dispositions](./finding-dispositions.md).

## Static evidence

noslop removes files whose diff paths match `generated` before it gathers evidence. The static stage
reports findings and extracts slices, which are facts about the change such as writes, migrations
and dependent code. The static stage can read unchanged files for context without adding them to the
diff. The router uses static evidence to choose depth and lenses. A missed defect recorded in SQLite
can keep a small change out of Light.

A risk class is a repo rule that matches changes by path or static detector. A match can require a
lens on a regular change even when the repo disables that lens. A small match can require a lens at
Standard. Deep requires stronger evidence, such as enough changed lines in the class's paths or a
consumer in another repo. Light groups the selected lenses to save calls. Standard and Deep use the
same grouping, so Deep can spend more effort without adding a review pass. At any depth, lenses with
different `model` values go into separate calls. Findings do not increase the chosen depth during
the review.

For changes limited to prose and instructions, the router considers only the corresponding lenses.
For sync and release changes, noslop runs the static checks and skips the regular lenses. The design
pass can run without a regular lens call. In a regular pull request review, noslop runs the design
pass if it is enabled and the summary has neither a lens head nor a lens key.

## Prompt coverage

The router gives the selected change to each group of lenses. The lenses in each group determine
which kinds of hunks and slices enter its prompt. The prompt planner leaves out files that match
`data` or take up more than `thresholds.maxFileChars` characters in the rendered prompt. The limit
counts slices as well as hunks, so a file can exceed the limit in one group's prompt and fit in
another's.

When a prompt exceeds `thresholds.maxCallChars`, the planner can split it at file boundaries and
leave out any file that cannot fit on its own. If listing every file as omitted would put the shared
prompt over the limit, the planner sends one oversized prompt with the remaining files. If the
inline prompt of the filter pass or the design pass exceeds the call limit, noslop sends its
non-data hunks in a file.

When a group leaves out a file, the result lists the omission for that group's lenses if another
planned part keeps the file and reads its kind of hunk. A lens call that fails again after a retry
contributes no findings. The result lists failed calls and their lenses separately from file
omissions.

## The filter pass

Lens calls look for problems and never weigh them. After them, one filter call reads every model
finding with the change, the rules files that apply to it and the repo's vision. It keeps a finding,
merges it into another that reports the same defect, or drops it because the fix costs more than the
failure it prevents. It drops a finding the code disproves too. Static findings skip the call and
stay in the result. So does a model finding that replaced a static finding of the same defect.

The model alone decides what to drop, whatever the severity of the finding. noslop overrides it only
when an answer is missing. It keeps a finding that has no verdict or that the model drops without a
reason. If the filter call fails, noslop keeps every finding. A merge stays within one file, and the
finding with the highest severity remains. The result lists each dropped finding with its reason.

## The next review

After a clean regular review, the GitHub summary records the lens head and a net-change key. If the
pull request's merge base changed between the review and the post, the summary records no lens head,
and the next regular review selects the whole change. When the key has per-file entries, each entry
identifies the file's patch. A `--fixes-only` run checks the answers to earlier findings and can
advance the summary's head and key without advancing the lens baseline. With no open finding, it
takes the current head, and it doesn't count as a newer review than one that read an earlier head. A
summary with failed calls disables incremental selection for the next regular run, even at the same
head. A failed regular review can carry the earlier lens key without advancing the baseline. That
key can keep a retry from counting as a first review for the design pass. The failed-call count
includes only lens, design and fix calls, because a failed filter call loses no finding.

When both keys hold per-file patch identities, noslop selects paths that have different identities
in the two keys or appear in only one key. The identity includes status and the previous path for a
rename. It ignores hunk coordinates so a rebase that only shifts lines keeps the same identity. When
GitHub supplies no patch, the identity uses the blob ID. A mode-only edit to a file already in the
diff can leave its identity unchanged because GitHub's patch omits the mode. noslop reviews the
selected files' current net diff from the merge base, so incremental review works even when a rebase
removes the previous head from the branch history. The model gets the whole pull request description
as context, with instructions to avoid judging the description from a partial diff.

When GitHub's file list is incomplete, the pull request head has moved, or the file key exceeds its
summary budget, noslop uses the head in place of the file keys. If either side has only a head,
noslop selects no files when the heads match and the whole change when they differ. Without a clean
lens baseline or with `--full`, noslop selects the whole change without comparing revisions. The CLI
accepts `--full` and `--fixes-only` only with `--pr`, rejects them together, and rejects explicit
base or head arguments with `--pr`.

The summary includes patch identities even for files that the result lists as omitted. A skipped
file with the same patch identity therefore stays out of later incremental reviews that compare file
keys. Raising a prompt limit alone does not put that file back in scope. If the patch identity
changes or noslop reviews the whole change, the planner considers the file again under the same
omission rules.
