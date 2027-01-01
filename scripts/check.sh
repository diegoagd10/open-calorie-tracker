#!/usr/bin/env bash
set -uo pipefail

cd "$(dirname "$0")/.."

part="${1:-all}"
case "$part" in
  all | code | failures | app) ;;
  *) echo "Use: bash scripts/check.sh [all | code | failures | app]"; exit 2 ;;
esac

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

e2e_guard() {
  local guard status
  guard=$(mktemp --suffix=.ts)
  git show origin/main:scripts/e2e-guard.ts > "$guard" 2>/dev/null || cp scripts/e2e-guard.ts "$guard"
  node "$guard"
  status=$?
  rm -f "$guard"
  return $status
}

if [ "$part" = all ] || [ "$part" = code ]; then
  run "tool versions match mise.toml (scripts/tool-versions.ts)" node scripts/tool-versions.ts
  run "known vulnerabilities (scripts/check-vulnerabilities.ts)" node scripts/check-vulnerabilities.ts
  run "English only (scripts/english-only.ts)" node scripts/english-only.ts
  run "Markdown links (scripts/check-markdown.ts)" node scripts/check-markdown.ts
  run "images in the pull request description (scripts/check-pr-images.ts)" node scripts/check-pr-images.ts
  run "no comments (scripts/no-comments.ts)" node scripts/no-comments.ts
  run "skills shared by Claude and Codex (scripts/skills-in-sync.ts)" node scripts/skills-in-sync.ts
  run "guard files closed to Claude and Codex (scripts/guard-lists.ts)" node scripts/guard-lists.ts
  run "feature architecture (scripts/check-architecture.ts)" node scripts/check-architecture.ts
  run "shared UI contract" node scripts/check-design.ts
  run "private functions with a single direct call" node scripts/check-single-use-functions.ts
  run "constants and helpers declared once (scripts/check-copies.ts)" node scripts/check-copies.ts
  run "explicit models" pnpm models
  run "API contract and data flow (scripts/check-api.ts)" node scripts/check-api.ts
  run "strict TypeScript" pnpm exec tsc --noEmit --incremental false
  run "migration rollback classification" bash scripts/check-pr-door.sh
  run "notice for lines that can lose or expose data" bash scripts/check-critical-changes.sh
  run "migrations match the schema (scripts/check-migrations.ts)" node scripts/check-migrations.ts
  run "no hand-written SQL (scripts/no-raw-sql.ts)" node scripts/no-raw-sql.ts
  run "data limited to the current user (scripts/check-scoped-data.ts)" node scripts/check-scoped-data.ts
  run "numbers saved without losing decimals (scripts/check-exact-numbers.ts)" node scripts/check-exact-numbers.ts
  run "one change, one write (scripts/check-atomic-writes.ts)" node scripts/check-atomic-writes.ts
  run "a scenario for every tool that changes data (scripts/check-tool-scenarios.ts)" node scripts/check-tool-scenarios.ts
  run "tests that no longer check what they did (scripts/lost-tests.ts)" node scripts/lost-tests.ts
  run "specs written before the implementation (scripts/e2e-guard.ts from main)" e2e_guard
  run "unused files and exports" pnpm exec fallow dead-code --only-rules unused-file,unused-export,unused-type,unused-class-member --fail-on-issues
  run "unused E2E helper properties" node scripts/check-unused-properties.ts
  run "format, lint and types (vp check)" pnpm exec vp check
fi

if [ "$part" = all ] || [ "$part" = failures ]; then
  run "every order of network failures (exploration/)" pnpm explore
  run "save once, model replayed on the real API (scripts/save-once/)" pnpm save-once
fi

if [ "$part" = all ] || [ "$part" = app ]; then
  run "production build (next build)" env NEXT_PUBLIC_SENTRY_DSN=http://test@127.0.0.1:3201/1 pnpm build
  run "pages closed without a session (scripts/check-private-pages.ts)" node scripts/check-private-pages.ts
  run "end-to-end tests (playwright, e2e/)" pnpm test
fi

echo
if [ ${#failed[@]} -eq 0 ]; then
  echo "All checks passed."
  exit 0
fi

echo "Failed checks:"
printf '  - %s\n' "${failed[@]}"
exit 1
