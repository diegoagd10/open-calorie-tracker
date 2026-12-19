#!/usr/bin/env bash
# The checks that have to pass before a PR can merge.
# Runs locally, in cloud sessions (through the Stop hook) and in CI, from a fresh clone.
# Every check runs even if an earlier one fails, so one run shows everything that's broken.
set -uo pipefail

cd "$(dirname "$0")/.."

# Install dependencies only when they're missing (fresh clone, cloud session, CI).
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

run "format, lint and types (vp check)" pnpm check
run "tests (vp test)" pnpm test
run "production build (next build)" pnpm build

echo
if [ ${#failed[@]} -eq 0 ]; then
  echo "All checks passed."
  exit 0
fi

echo "Failed checks:"
printf '  - %s\n' "${failed[@]}"
exit 1
