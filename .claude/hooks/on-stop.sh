#!/bin/bash

[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 2

max_tries=3
session_id=$(jq -r '.session_id // "unknown"' 2>/dev/null || echo unknown)
tries_file="${TMPDIR:-/tmp}/claude-stop-tries-${session_id}"
tries=$(cat "$tries_file" 2>/dev/null || echo 0)

tool_env=$(mktemp)
CLAUDE_ENV_FILE="$tool_env" bash .claude/hooks/session-start.sh </dev/null >/dev/null 2>&1
. "$tool_env"
rm -f "$tool_env"

if bash scripts/check.sh >&2; then
  rm -f "$tries_file"
  exit 0
fi

tries=$((tries + 1))
if [ "$tries" -ge "$max_tries" ]; then
  rm -f "$tries_file"
  echo "Checks still fail after $max_tries tries. Stopping; say in the PR what is still failing." >&2
  exit 0
fi
echo "$tries" > "$tries_file"

echo "Checks failed"
echo "Checks failed (try $tries of $max_tries). Fix what failed above, then finish again." >&2
exit 2
