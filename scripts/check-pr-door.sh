#!/usr/bin/env bash
set -euo pipefail

scanner="$(git rev-parse --show-toplevel)/scripts/pr-door.ts"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
unset GITHUB_OUTPUT GITHUB_STEP_SUMMARY
cd "$work"
git init -q
mkdir drizzle
echo 'CREATE TABLE session (user_id TEXT);' > drizzle/0000.sql
git add drizzle
git -c user.name=Test -c user.email=test@example.invalid commit -qm baseline

cat > drizzle/0001.sql <<'SQL'
CREATE TABLE `food` (name TEXT);
CREATE TABLE IF NOT EXISTS session (user_id TEXT);
CREATE INDEX session_lookup ON session (user_id);
CREATE UNIQUE INDEX food_name ON "Food" (name);
SQL
node "$scanner" HEAD | grep -Fx '## 🟢 Two-way door'

cat > drizzle/0002.sql <<'SQL'
CREATE UNIQUE INDEX IF NOT EXISTS one_per_name ON food (name);
CREATE UNIQUE INDEX session_one_per_user ON session (user_id);
SQL
git add drizzle
git -c user.name=Test -c user.email=test@example.invalid commit -qm migration
result=$(node "$scanner" HEAD^ HEAD)
grep -Fx '## 🔴 One-way door' <<< "$result"
grep -Fx -- '- drizzle/0002.sql:2 · CREATE UNIQUE INDEX' <<< "$result"
test "$(grep -c 'CREATE UNIQUE INDEX' <<< "$result")" = 1
