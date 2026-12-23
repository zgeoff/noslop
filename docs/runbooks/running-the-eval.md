# Running the eval

Run the eval before and after you change review behavior. Replay the same labelled changes to
compare which defects each version catches and which findings each version gets wrong. Repeat the
baseline to measure how much two runs can differ on their own. See the
[review overview](../architecture/overview.md) for how the eval fits into the review process.

1. **Prepare the cases.** Keep the corpus and its results outside the public repo. Give each case a
   stable, unique ID, and verify that you have its commits in the local clone. Use the
   [case schema](../../modules/eval/src/corpus/case.ts) for `case.json`.

   Judge each reference finding against the change and its outcome. Label a real defect
   `true-positive`, an incorrect finding `false-positive`, and an unresolved finding `disputed`. If
   you're unsure how to label a finding, ask the owner to decide. Record missed defects as escapes.
   Mark whether each escape was visible in the diff. When you can, anchor the escape at the case
   head. Add an entry in `silences` when you expect a lens to stay quiet, such as after correcting a
   false alarm. For a fix-check case, use the head the live check judged. Read the code at that head
   to label the expected verdict. When you set `vision` in the config, noslop reads the section from
   each case's base commit, as a review does. See
   [finding dispositions](../architecture/finding-dispositions.md).

2. **Check routing before you call a model.** From the checkout with the config you're testing, run
   `noslop eval --corpus <corpus_folder> --static`. Before running more cases, fix schema errors and
   investigate any case noslop couldn't plan. If you changed routing, inspect any labelled P1 or
   escape routed to Light. See [the depth decision](../decisions/0007-depth-and-models.md).

3. Model calls can incur charges and send case evidence to the provider. If the owner hasn't
   approved that provider for the corpus, get approval before running the sample. See
   [review trust](../architecture/review-trust.md).

   Try a few cases with the chosen adapter, a small `--limit`, and a fresh `--out`. The static pass
   skips the labelled-path check. If the model replay reports a missing labelled path, check the
   recorded head and correct the anchor before retrying. If you can't access the adapter, ask the
   owner to restore access before you run the full eval.

4. A replay can overwrite recorded results and deletes the `work` subdirectory inside its output
   directory on completion.

   Record two baseline runs, then run the candidate. Give each run its own fresh `--out` and keep
   each `runs.json`. Hold the cases, rules, and model settings fixed across runs except for the
   change you're testing.

   If a run stops partway, repeat its command with `--resume` and use the original directory for
   `--out`. The CLI skips every case ID in `runs.json`, including recorded failures. To retry those
   failures after fixing the cause, start a fresh run. If the interrupted write left an unreadable
   checkpoint, resume from a valid backup or start in a fresh directory. See the
   [eval command](../../apps/cli/src/eval/run-eval-command.ts).

5. **Compare the candidate with the baselines.** On the candidate run, pass the first baseline
   `runs.json` to `--baseline` and both baseline files to `--noise-floor`. Check failures and gaps
   in coverage before comparing scores. Check how many cases succeeded in both baseline runs. Only
   those cases count toward the noise floor.

   For each score you compare, check the difference between the two baseline scores. Treat changes
   within that range as inconclusive. Check which defects the candidate found or missed. If the
   candidate produces more findings, sample unlabelled findings before judging the increase. Compare
   fix-check verdicts in the saved reports. If you add labels, score the candidate and the baselines
   against the same revised corpus. For the report fields, see the
   [report renderer](../../modules/eval/src/runs/render-eval-report.ts) and the
   [eval command](../../apps/cli/src/eval/run-eval-command.ts).
