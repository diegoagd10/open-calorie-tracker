#!/usr/bin/env bash
set -uo pipefail

cd "$(dirname "$0")/.."

if [ ! -d node_modules ]; then
  echo "==> pnpm install --frozen-lockfile"
  pnpm install --frozen-lockfile || { echo "FAILED: pnpm install"; exit 1; }
fi

failed=()

run() {
  local name="$1"
  shift
  echo "==> $name"
  if ! "$@"; then
    failed+=("$name")
  fi
}

run "tool versions match mise.toml (scripts/tool-versions.ts)" node scripts/tool-versions.ts
run "no comments (scripts/no-comments.ts)" node scripts/no-comments.ts
run "skills shared by Claude and Codex (scripts/skills-in-sync.ts)" node scripts/skills-in-sync.ts
run "feature architecture (scripts/check-architecture.ts)" node scripts/check-architecture.ts
run "format, lint and types (vp check)" pnpm check
run "production build (next build)" pnpm build
run "end-to-end tests (playwright, e2e/)" pnpm test

echo
if [ ${#failed[@]} -eq 0 ]; then
  echo "All checks passed."
  exit 0
fi

echo "Failed checks:"
printf '  - %s\n' "${failed[@]}"
exit 1
