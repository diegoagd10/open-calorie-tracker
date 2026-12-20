#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

tool_version() {
  sed -n "s/^$1 *= *\"\([0-9.]*\)\"/\1/p" mise.toml
}

node_version=$(tool_version node)
pnpm_version=$(tool_version pnpm)

npm --cache /workspace/.tracker/npm install --prefix /workspace/.tracker \
  --no-save --no-package-lock \
  "node-linux-x64@${node_version:?Missing Node version in mise.toml}" \
  "pnpm@${pnpm_version:?Missing pnpm version in mise.toml}"

source .codex/activate.sh
node scripts/tool-versions.ts
pnpm install --frozen-lockfile
