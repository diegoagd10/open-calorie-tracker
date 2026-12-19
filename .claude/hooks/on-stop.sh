#!/bin/bash
# .claude/hooks/on-stop.sh
# Runs scripts/check.sh when Claude wants to end its turn, and sends it back if a check fails.
# Exit 0 lets Claude stop, exit 2 sends it back with stderr.

# Only in a cloud session: hooks run outside the sandbox, so on a laptop the tests could reach everything.
[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 2

# Give up after three failed tries in a row, so a check Claude can't fix doesn't loop forever.
# CI still runs every check on the PR, so failing code can't merge.
session_id=$(jq -r '.session_id // "unknown"' 2>/dev/null || echo unknown)
tries_file="${TMPDIR:-/tmp}/claude-stop-tries-${session_id}"
tries=$(cat "$tries_file" 2>/dev/null || echo 0)

# The checks pass, so Claude can stop
if bash scripts/check.sh >&2; then
  rm -f "$tries_file"
  exit 0
fi

tries=$((tries + 1))
if [ "$tries" -ge 3 ]; then
  rm -f "$tries_file"
  echo "Checks still fail after 3 tries. Stopping; say in the PR what is still failing." >&2
  exit 0
fi
echo "$tries" > "$tries_file"

# They don't, so send Claude back.
# Keep the stdout echo: if stdout is empty and stderr says "no such file" (tests can print that),
# Claude Code assumes the hook script itself is missing.
echo "Checks failed"
echo "Checks failed (try $tries of 3). Fix what failed above, then finish again." >&2
exit 2
