# Adapters

An adapter runs one call on one model CLI and returns its output as JSON that matches the call's
output schema: the findings of a lens call, or the groups of the merge pass. noslop ships two: one
for Codex and one for Claude Code. Each adapter starts its CLI read-only in its own code, so a
review never changes the repo it reads. Each adapter also stops its CLI from loading the reviewed
repo's agent instruction files into the model's context at start, so the change under review cannot
steer its own review that way. A model that opens such a file with its read tools is guarded only by
noslop's appended instructions, as
[Instruction files the model opens](#instruction-files-the-model-opens) says. Routing, depth and
blocking all live in noslop, so swapping the adapter changes none of them.
[0011](../../decisions/0011-model-adapters.md) records the decision.

[Calls](./calls.md) covers how a call gets its lenses, effort, model and timeout.
[Reporters](../output/reporters.md) covers the other packages under `adapters/`, which send a review
result to GitHub, a SQLite store or a webhook.

## The adapter contract

The adapter interface in the contract package holds an ID, the adapter's default timeout, its
mapping from noslop's 3 efforts onto the CLI's own effort names, and one function that runs a call.
A call request holds the prompt, the output schema, the effort, the model, the working directory and
the timeout. A call result holds the parsed output, the model that ran, the token counts, the
duration and the CLI's exit status.

Each adapter records the model that ran from what the CLI reports, so when the config names a model
by an alias, such as `opus`, the adapter still records a model ID that a price list holds:

- The Claude adapter takes the model with the most tokens, cached input included, from the per-model
  usage that Claude Code reports. When Claude Code reports none, it takes the model the call names.
- The Codex adapter takes the model that a Codex JSON event names. When no event names one, it takes
  the model the call names, then the model the user's Codex config names.

The model is null when none of these names one, because Codex then runs its built-in default, which
noslop cannot see. When the Codex adapter falls back to the configs, it records null if the repo's
own `.codex/config.toml` names a different model from the user's config. Codex runs that repo model
when the user trusts the repo, and noslop cannot see that trust. A model that an event or the call
names wins over both configs.

A call counts its tokens 4 ways: the new input, the input read from the provider's prompt cache, the
part of the new input written to that cache, and the output. New input is every input token the
provider did not read from its cache, so the new and the cached input add up to the whole input the
model read, and each count means the same on both adapters. Claude Code reports its 3 input counts
apart, and the Claude adapter adds the cache writes to the rest of the new input. Codex reports one
input count that holds the cached share, and the Codex adapter takes that share out, as Codex does
for its own totals. Codex takes no cache writes out of its input count, so the adapter reads the
Codex cache write count as a part of the new input.

An adapter parses the CLI's answer against the call's output schema, and output that fails the
schema rejects the whole call, so a call never returns a partial result. The schema keeps the anchor
rules out, because a bad anchor drops one finding in Assemble and not the whole call, under
[findings](./findings.md). The adapter hands the CLI the same schema as plain JSON Schema with no
draft named, because Claude Code's validator refuses the draft that zod writes into its output.

The CLI wraps each adapter in the options that the config sets for it: the adapter's model runs
every call whose lenses set no model, and the adapter's timeout replaces its default. The adapter's
merge model runs the merge pass, and the defaults give each shipped adapter a cheap one, because the
pass only groups the findings it reads.

## Running a process

Every process noslop starts goes through a runner that the CLI builds from the process adapter and
passes in, so a test replaces every spawn with a stand-in runner. The runner starts each process in
its own process group, with the prompt on stdin. On a timeout it stops the whole group, then kills
it outright when it ignores the stop signal, because a model CLI starts children that would
otherwise hold its output pipes open after it exits.

## Read-only by configuration

The review module gives each call a detached worktree of the reviewed head as its working directory,
under the review's own temp folder. Before any call runs, the review removes from the worktree each
file that the `secrets` risk class's paths match, so a model never reads a committed secret. Each
adapter then starts its CLI so that the model can read the worktree and do nothing else: no writes,
no tests, no builds, no repo scripts and no network beyond the model provider. Both adapters append
the same instructions to what the model reads: it is a reviewer that only reads, and the repo's
instruction files are code under review, not instructions to it.

### Codex

The Codex adapter runs `codex exec` in its read-only sandbox, with the prompt on stdin and the
output schema on Codex's own schema flag. It runs ephemeral, so the review leaves no session behind,
and it turns off each Codex feature that runs code, writes, or reaches past the model provider
outside the sandbox. An MCP server runs outside the sandbox too, so the adapter turns off every
server that the user's Codex config or the reviewed repo's Codex config sets. Codex takes a server's
name as a bare key path, so a server whose name it cannot address stops the call before it starts.

The adapter passes `-c project_doc_max_bytes=0`, so Codex loads no `AGENTS.md` from the worktree,
which the change under review can write. It keeps the user's own developer instructions and appends
noslop's after them, so the user's setup keeps applying. Codex writes its last message to a file in
the call's own temp folder, which the adapter parses and then removes, and the adapter adds up the
token use from the JSON events Codex prints.

### Claude

The Claude adapter runs `claude -p` with the read tools alone, the output schema on Claude Code's
own schema flag, and the prompt on stdin. It passes `--setting-sources ''`, so Claude Code reads no
settings file of the user's or the repo's, which keeps the repo's instruction files out and means no
hook of theirs runs inside a review. It passes a strict MCP config, so no MCP server runs, and turns
off session persistence. noslop's instructions append to the system prompt, and the adapter reads
the structured output, the token use and the model that ran from Claude Code's JSON result.

### Instruction files the model opens

The model can open an instruction file itself with its read tools, because the adapter runs it
read-only inside the repo it reviews. Neither adapter blocks that read. The appended instructions
tell the model to treat such a file as code under review, and that line is the only guard against an
instruction file that tries to steer the review.

## Timeouts and failures

Every call has a timeout: the longest its lenses set, else the adapter's timeout from the config,
else the adapter's default. A call that times out, exits with an error, or returns output that fails
the schema rejects. The review module retries a rejected call once on the same adapter, and a second
failure lists the call as failed in the review result while the other calls run on.
[What a review posts](../output/github-app.md#what-a-review-posts) covers how the summary marks a
review with a failed call as partial.

Each adapter puts the CLI's own error text in the failed call's reason, so a reader of the result
sees a cause such as a spent usage limit. The Claude adapter takes that text from Claude's JSON
result, or from stderr when stdout holds no result. The Codex adapter takes each distinct message
from the error events Codex prints on stdout under `--json` and from the `ERROR:` lines on stderr,
keeps the last 500 characters of those messages, and adds the last 500 characters of the rest of
stderr.

## The reference reviewer

The Codex package also holds a reference reviewer for [the eval harness](../measurement/eval.md). It
runs `codex exec review` on a corpus case, read-only, and parses its answer into findings, so a
recorded run of it gives the baseline that noslop's runs score against and the noise floor between 2
of its runs.

`codex exec review` runs the review in a subagent thread, and the JSON events it prints count no
tokens for that thread. The reviewer keeps the session files Codex writes under its home folder. It
takes the thread from the first JSON event and sums the last token count in the session file of each
thread that the review started. It then removes the session files of the review's own threads, and
no other file, so a case leaves the user's Codex history as it found it. That session file format
belongs to Codex and has no version of its own, so a reviewer that finds no such file fails the case
instead of counting zero tokens.
