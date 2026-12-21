<div align="center">
  <h1>noslop</h1>

  <p>
    <a href="https://www.npmjs.com/package/@noslop/cli"><img src="https://img.shields.io/npm/v/@noslop/cli" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="./docs/README.md">Documentation</a> •
    <a href="./docs/guides/set-up-a-repo.md">Set up a repo</a> •
    <a href="./docs/guides/add-your-own-rules.md">Add your own rules</a>
  </p>
</div>

DIY AI code review pipeline. Front loaded static analysis feeding multi-lens review w/ depth routing
& BYO configuration.

**Warning**: this might be slop.

## Install

noslop runs on [Bun](https://bun.sh), and reviews through a signed-in Codex or Claude Code CLI on
your `PATH`:

```bash
bun add -g @noslop/cli
```

## Usage

### Review your branch

```bash
noslop review
noslop review --adapter claude
```

### Review a pull request

```bash
noslop review --pr 41 --repo example-org/shop --report github
noslop check --pr 41 --repo example-org/shop
```

### Answer a finding

Reply to the finding's comment, and start with the answer:

```text
not-a-defect the caller already holds the lock

Both callers take the lock in withStock before they reach this line.
```

### Bring your rules

```markdown
## Error handling

Never swallow an error in a catch block. Rethrow it, or log it with the input that caused it.
```

```json
{ "rules": "./rules.md" }
```

## Features

- **[Code before models](./docs/architecture/review-scope.md#static-evidence):**
  one parse finds what code can decide, and sends each lens only its slice.
- **[14 lenses, picked by the change](./docs/architecture/review-scope.md#static-evidence):**
  correctness runs on every code change, and every other lens waits for its trigger.
- **[Depth by risk](./docs/architecture/review-scope.md#static-evidence):** a small
  change gets a light look, and a change to a risk class gets a deep one.
- **[Quote the rule or drop it](./docs/architecture/review-trust.md#access-to-the-proposed-code):**
  a taste finding must quote your rules file, and noslop drops it when the quote isn't there.
- **[Every finding answered](./docs/architecture/finding-dispositions.md#confirmations-and-the-check):**
  the `noslop` check run passes once no finding is open, so a branch rule can gate the merge on it.
- **[Read-only](./docs/architecture/review-trust.md#access-to-the-proposed-code):**
  noslop never writes to your repo.

## Documentation

You can review a repo without a config file. Read how noslop [loads review policy](./docs/architecture/review-trust.md#review-policy).
Find the guides, architecture and decisions in the [docs index](./docs/README.md).
