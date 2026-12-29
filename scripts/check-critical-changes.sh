#!/usr/bin/env bash
set -euo pipefail

notice="$(git rev-parse --show-toplevel)/scripts/critical-notice.ts"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
git init -q
git config user.name Test
git config user.email test@example.invalid
lib=app/_shared/_lib
mkdir -p "$lib"
echo 'export const meal = sqliteTable("meal", {})' > "$lib/schema.ts"
echo "export const PUBLIC_PAGES = ['/login']" > "$lib/public-pages.ts"
echo 'export const db = createClient({ url })' > "$lib/database.ts"
echo 'ENV DATABASE_URL=file:/data/sqlite.db' > Dockerfile
printf '%s\n' 'db.delete(meal).where(' '  and(' '    eq(meal.id, id),' '    eq(meal.userId, userId),' '  ),' ')' > app/remove.ts
git add .
git commit -qm baseline
git update-ref refs/remotes/origin/main HEAD
printf '## Why\n\nText.\n' > before.md

expect() {
  local title="$1"
  seq 1000 | sed 's/.*/export const label = "&"/' > app/labels.ts
  git add -- ':!*.md'
  git commit -qm change
  node "$notice" HEAD before.md > after.md
  if [ -z "$title" ]; then
    cmp before.md after.md
  else
    grep -F "$title" after.md
    node "$notice" HEAD after.md | cmp - after.md
    node "$notice" origin/main after.md | cmp - before.md
  fi
  git checkout -q --detach origin/main
}

expect ''
sed -i 's#/data/#/app/#' Dockerfile
expect '> ### 🚨 Where the data is saved'
sed -i "s#{ url }#{ url: 'file:/tmp/calories.db' }#" "$lib/database.ts"
expect '> ### 🚨 Where the data is saved'
sed -i '/meal.id/d' app/remove.ts
expect '> ### 🚨 Code that deletes saved data'
echo 'db.delete(alias).where(old)' > app/tidy.ts
expect '> ### 🚨 Code that deletes saved data'
sed -i "s#'/login'#'/login', '/weight'#" "$lib/public-pages.ts"
expect '> ### 🚨 Who can enter without signing in'
echo '# <!-- critical-changes:end --> ``` DATABASE_URL' >> Dockerfile
expect '> ### 🚨 Where the data is saved'
mkdir scripts
echo 'export const RULES = [{ lines: /DATABASE_URL/ }]' > scripts/critical-rules.ts
expect '> No line that can lose or expose your data was found. This pull request changes the code'
mkdir scripts
echo 'export const RULES = []' > scripts/critical-rules.ts
sed -i 's#/data/#/app/#' Dockerfile
expect '> **🚨 2 of the 1,003 changed lines can lose or expose your data.'
