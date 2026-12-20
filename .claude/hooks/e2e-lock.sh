#!/bin/bash

cd "$CLAUDE_PROJECT_DIR" || exit 0

file=$(jq -r '.tool_input.file_path // .tool_input.notebook_path // empty')
[ -n "$file" ] || exit 0
file=$(realpath -m --relative-to="$CLAUDE_PROJECT_DIR" "$file")

case "$file" in
  e2e/*) ;;
  *) exit 0 ;;
esac

base=$(git merge-base HEAD origin/main 2>/dev/null) || exit 0

if git cat-file -e "$base:$file" 2>/dev/null; then
  echo "$file is already on main, so it is locked. If you think this spec is wrong, stop and explain why to the owner; don't work around it." >&2
  exit 2
fi

outside_specs=(. ':!e2e' ':!playwright.config.ts')
if [ -n "$(git diff --name-only "$base" -- "${outside_specs[@]}")$(git ls-files --others --exclude-standard -- "${outside_specs[@]}")" ]; then
  echo "This branch already changes files outside e2e/, so its specs are locked. Write every spec before any other change. If a spec is wrong, stop and explain why to the owner." >&2
  exit 2
fi

exit 0
