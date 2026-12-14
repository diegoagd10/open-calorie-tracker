#!/usr/bin/env bash
set -eu -o pipefail
export OCT_URL=http://localhost:5090
C=.claude/skills/verify-open-calorie-tracker/control-oct.ts
d=/tmp/oct-chain/p09
export CALORIE_STATE=$d/drill-$(date +%s)
mkdir -p "$CALORIE_STATE/backups"
sha=$(git rev-parse HEAD)
test "$sha" = "$(cat "$d/gates/head")"
jq -e --arg sha "$sha" '.app=="docker" and .source.commit==$sha and .source.clean and .webUrl=="http://localhost:5090"' /tmp/oct-verify-5090/state.json >/dev/null
container_for_drill(){
  local id
  id=$(docker ps -q --no-trunc --filter label=com.docker.compose.project=oct-verify-5090 --filter "label=com.docker.compose.service=$1")
  [[ "$id" =~ ^[0-9a-f]{64}$ ]]
  printf %s "$id"
}
api=$(container_for_drill api)
web=$(container_for_drill web)
[[ "$api" =~ ^[0-9a-f]{64}$ && "$web" =~ ^[0-9a-f]{64}$ && "$api" != "$web" ]]
[[ $(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/app/data"}}{{.Source}}{{end}}{{end}}' "$api") == /tmp/oct-verify-5090/db ]]
echo "Head $sha"
echo "Isolated verification project oct-verify-5090"
source <(sed '/^main "\$@"$/d' "$d/local/bin/calorie-deploy")
set -e
container(){
  case $1 in
    api) echo "$api" ;;
    web) echo "$web" ;;
    *) return 1 ;;
  esac
}
api_image=$(running_image api)
web_image=$(running_image web)
TARGET=$sha
DATABASE=$(database_path)
test "$DATABASE" = /tmp/oct-verify-5090/db/sqlite.db
BACKUP=$CALORIE_STATE/backups/initial.db
copy_database "$DATABASE" "$BACKUP"
FINGERPRINT=$(schema_fingerprint "$BACKUP")
start_tag(){
  [[ $2 == rollback ]] || return 1
  docker start "$api" "$web" >/dev/null || return 1
  [[ $(running_image api) == "$api_image" && $(running_image web) == "$web_image" ]] || return 1
  healthy 15
}
healthy 1
$C login >/dev/null
$C api POST /v1/water-entries --body '{"amount":8}' | jq -e '.status==201' >/dev/null
docker stop "$web" > /dev/null
if healthy 1; then exit 5; fi
echo "PASS induced health failure"
roll_back
test ! -e "$JOURNAL"
[[ $(sqlite3 -readonly "$DATABASE" 'select count(*) from water_entries where amount=8') == 1 ]]
$C api GET /v1/water-entries/1 | jq -e '.status==200 and .body.amount==8' >/dev/null
echo "PASS both original image IDs, health on web and API, newer entry retrieved after restart"
docker exec "$api" node --input-type=module -e "import { DatabaseSync } from 'node:sqlite'; const db=new DatabaseSync('/app/data/sqlite.db'); db.exec('CREATE TABLE drill_sessions(id integer)'); db.close()"
docker stop "$web" > /dev/null
if healthy 1; then exit 6; fi
code=0
(roll_back || rollback_failed) || code=$?
test "$code" = 30
test -d "$HOLD"
test -s "$JOURNAL"
[[ $(docker inspect --format '{{.State.Running}}' "$web" "$api" | sort -u) == false ]]
[[ $(sqlite3 -readonly "$DATABASE" 'select count(*) from water_entries where amount=8') == 1 ]]
[[ $(sqlite3 -readonly "$DATABASE" "select count(*) from sqlite_schema where name='drill_sessions'") == 1 ]]
echo "PASS changed schema kept latest data, both containers stopped, maintenance block and journal persisted"
