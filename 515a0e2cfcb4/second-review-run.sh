#!/usr/bin/env bash
# Runs the second review's tests, the controls and the earlier #N regressions.
set -uo pipefail
cd <repo>
status=0
echo "== HEAD $(git rev-parse --short HEAD)"
echo "== API: apps/api/test/connection-regressions.e2e-spec.ts"
(cd apps/api && pnpm exec vp test run test/connection-regressions.e2e-spec.ts) || status=1
echo "== web build"
pnpm --filter web build >/dev/null || status=1
echo "== web: apps/web/test/connections.e2e-spec.ts (Chromium)"
(cd apps/web && pnpm exec vp test run test/connections.e2e-spec.ts) || status=1
echo "== exit $status"
exit $status
