#!/usr/bin/env bash
# Packs the built CLI with no credential, and lists the tarball with its SHA-256 in the shape that
# tools' pack-npm-tarballs.sh writes and its npm-publish.yml reads. That script packs packages/*,
# and the CLI package is the build output in apps/cli/dist.
# Run from the repo root, after bun run build:cli.
# Usage: pack-cli.sh
# Env: GITHUB_OUTPUT, the step's output file (unset: no output).
# Writes packed=<JSON array> to $GITHUB_OUTPUT: one entry, with folder, name, version, file
# (relative to dist/cli-tarball) and sha256.
set -euo pipefail

out=dist/cli-tarball

bun run pack:cli

file=$(cd "$out" && ls -- *.tgz)
sha256=$(sha256sum "$out/$file" | cut -d' ' -f1)
packed=$(jq -c --arg file "$file" --arg sha256 "$sha256" \
  '[{folder: "apps/cli", name, version, file: $file, sha256: $sha256}]' apps/cli/dist/package.json)
echo "packed $packed"

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  echo "packed=$packed" >> "$GITHUB_OUTPUT"
fi
