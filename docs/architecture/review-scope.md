# Review scope

noslop reviews the net change in a pull request. Static evidence sets depth and selects lenses before a regular review calls a model. A lens call can leave files out when its prompt cannot fit them, and a failed call leaves its part unchecked. With per-file keys, noslop compares patches against the clean lens baseline, so a new commit alone does not make it reread the change.

```mermaid
flowchart LR
    A["Current pull request patches"] --> B["File selection"]
    S["GitHub summary"] --> B
    B --> C["Static evidence"]
    C --> D["Lens calls"]
    D --> E["Review result"]
    E -->|Publish| S
```

A lens checks one aspect of the change, such as correctness. The net change is the diff from the pull request's merge base to its head. A clean lens review is a regular review whose result lists zero failed calls. It can still report findings or leave files out.

## Static evidence

noslop removes files whose diff paths match `generated` before it gathers evidence. The static stage makes findings of its own and extracts slices, which are facts about the change such as writes, migrations and dependent code. It can read unchanged files for context without adding them to the diff. The router uses static evidence to choose depth and select lenses, so it can spend less on a small, low-risk change without asking a model to judge the risk.

A risk class is a repo rule that marks a change by path or static detector. It can force a lens on a regular change even when the repo disables that lens. A small match can force a lens at Standard, since Deep needs stronger evidence, such as enough changed lines in the class's paths or a consumer in another repo. Light groups the selected lenses to save calls. Standard and Deep use the same grouping, so Deep can spend more effort without adding a review pass. At any depth, lenses with different `model` values go into separate calls. Findings do not increase the chosen depth during the review.

For changes limited to prose and instructions, the router considers only the corresponding lenses. It selects zero regular lenses for sync and release changes, leaving the static checks in place. The optional design pass has its own first-review rule and can run without a regular lens call.

## Prompt coverage

The router gives the selected change to each group, whose lenses determine which kinds of hunks and slices enter the prompt. It leaves out files that match `data` or whose rendered contribution exceeds `thresholds.maxFileChars`. Since that contribution includes the file's slices, one group can leave out a file whose hunks another group receives.

When a prompt exceeds `thresholds.maxCallChars`, the planner can split it at file boundaries. During splitting, a file that cannot fit on its own stays out whole. When shared input plus omission entries for every file exceed the limit, the planner sends a single oversized prompt with the remaining files. The design pass supplies its non-data hunks through a file when its inline prompt exceeds the call limit.

The review result lists an omission by lens when another planned part keeps the file and reads hunks of its kind. A lens call that fails again after a retry leaves its part unchecked. Other calls' findings remain eligible for the result, which records failed calls and their lenses separately from file omissions.

## The next review

After a clean regular review, the GitHub summary records the lens head and net-change key, which identifies the pull request's patch per file when available. A `--fixes-only` run checks reported fixes to earlier findings. It can advance the summary's head and key without advancing the lens baseline. A summary with failed calls disables incremental selection for the next regular run, even at the same head. A failed regular review can carry the earlier lens key without advancing the baseline. That key can keep a retry from counting as a first review for the design pass. The result counts failed lens, design and fix calls here. A failed pass that only groups duplicate findings keeps the existing findings and does not count toward that total.

When both keys hold per-file patch identities, noslop selects paths whose identity changed or that appear in just one key. The identity includes status and the previous path for a rename. It ignores hunk coordinates so a rebase that only shifts lines keeps the same identity. It uses the blob ID when GitHub supplies no patch. A mode-only edit to a file already in the diff can leave its identity unchanged because GitHub's patch omits the mode. noslop reviews the selected files' current net diff from the merge base, so incremental review works even when a rebase removes the previous head from the branch history. The model gets the whole pull request description as context, with instructions against judging it by a partial diff.

When GitHub's file list is incomplete, the head no longer matches, or the file key exceeds its summary budget, noslop uses the head in place of the file keys. If either side has only a head, the same head selects zero files and a different head gets a full review. In the absence of a clean lens baseline, the review covers the whole change. `--full` also bypasses the comparison. The CLI accepts `--full` and `--fixes-only` only with `--pr`, rejects them together, and rejects explicit base or head arguments with `--pr`.

The summary keys the pull request's patches even when the result lists file omissions. A skipped file with the same patch identity therefore stays out of later incremental reviews that compare file keys. Raising a prompt limit alone does not put that file back in scope. A changed patch identity or a return to full scope makes the file eligible for planning again, where the same omission rules still apply.
