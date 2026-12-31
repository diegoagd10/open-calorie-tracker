#!/usr/bin/env bash
set -euo pipefail

work=$(mktemp -d .guard-XXXXXXXX)
trap 'rm -rf "$work"' EXIT
node - "$work" "${1:-.github/workflows/guard-changes.yml}" <<'NODE'
const { readFileSync, writeFileSync } = require('node:fs')
const [, , dir, file] = process.argv
const steps = require('yaml').parse(readFileSync(file, 'utf8')).jobs['guard-changes'].steps
const label = steps.find(step => step.id === 'label')
writeFileSync(dir + '/pending', steps[0].run)
writeFileSync(dir + '/label', label.run)
writeFileSync(dir + '/publish', steps.at(-1).run)
if (label.if) writeFileSync(dir + '/conditional', label.if)
NODE

GITHUB_EVENT_PATH=$work/event
GITHUB_OUTPUT=$work/output
GITHUB_REPOSITORY_OWNER=owner
HEAD_SHA=a
GITHUB_REPOSITORY=example
RUN_URL=run
EVENTS=events
PULL=pull
label=guard-change-approved
event='{"event":"labeled","id":42,"actor":{"login":"owner"},"performed_via_github_app":null,"label":{"name":"guard-change-approved"}}'
history="[$event]"
previous='[]'
labels='[{"name":"guard-change-approved"}]'

gh() {
  case "$*" in
    "api $STATUS -f context=guard changes -f state="*) echo "$*" >> "$work/status" ;;
    *commits/a/statuses*) echo "$previous" ;;
    *commits/b/statuses*) echo "[]" ;;
    *events*--jq*) jq -r "${!#}" <<< "$history" ;;
    *events*) echo "$history" ;;
    *pull*) echo '{"head":{"sha":"'"$HEAD_SHA"'"},"labels":'"$labels"'}' ;;
    *) exit 1 ;;
  esac
}

check() {
  local GITHUB_RUN_ATTEMPT=$2 DECISION=failure PROOF='' PRIOR='' result=0
  local STATUS=repos/example/statuses/$HEAD_SHA
  : > "$work/status"
  echo "{\"action\":\"$1\",\"sender\":{\"login\":\"owner\"},\"label\":{\"name\":\"$label\"}}" > "$GITHUB_EVENT_PATH"
  : > "$GITHUB_OUTPUT"
  (source "$work/pending")
  PRIOR=$(sed -n 's/^prior=//p' "$GITHUB_OUTPUT")
  if [[ ! -f $work/conditional || ( $1 == labeled && $2 == 1 ) ]]; then
    set +e
    (set -e; source "$work/label")
    result=$?
    set -e
  fi
  [[ $result == "${4:-0}" ]]
  if grep -qx approved=true "$GITHUB_OUTPUT"; then DECISION=success; fi
  PROOF=$(sed -n 's/^proof=//p' "$GITHUB_OUTPUT")
  (source "$work/publish")
  states=$(sed -n 's/.*state=\([^ ]*\).*/\1/p' "$work/status")
  echo "$1 attempt $2 expected $3 got ${states##*$'\n'}"
  [[ $states == $'pending\n'"$3" ]]
}

check labeled 1 success
proof=$(sed -n 's/.*description=\(.*\) -f target_url=.*/\1/p' "$work/status")
previous='[{"context":"guard changes","creator":{"login":"github-actions[bot]"},"state":"success","description":"'"$proof"'"}]'
check opened 1 success
check synchronize 1 success
check labeled 2 success
previous="${previous/github-actions/other}" check opened 1 failure
labels='[]' check opened 1 failure 1
history='[]' check labeled 1 failure
history="[$event,{\"event\":\"unlabeled\",\"label\":{\"name\":\"$label\"}}]" check labeled 2 failure
history=$(jq '.[0].performed_via_github_app = {}' <<< "$history") check labeled 1 failure
history="[${event/owner/other}]" check labeled 1 failure
history="[${event/42/43}]" check reopened 1 failure
previous='[{"context":"guard changes","state":"failure"}]'$'\n'"$previous" check opened 1 failure
HEAD_SHA=b
check synchronize 1 failure
check labeled 2 failure
