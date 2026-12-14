#!/usr/bin/env bash
set -eu
root=/tmp/oct-chain/lint
out="$1"
mkdir -p "$out"
git rev-parse HEAD > "$out/head.txt"
"$root/node_modules/.bin/eslint" -v > "$out/eslint-version.txt"
git ls-files -z '*.ts' '*.tsx' '*.mts' '*.cts' | xargs -0 "$root/node_modules/.bin/eslint" --no-config-lookup --config "$root/eslint.config.mjs" --format json > "$out/all.json" || test "$?" = 123
node /tmp/oct-chain/lint/regression.cjs "$out" "${2:-}"
