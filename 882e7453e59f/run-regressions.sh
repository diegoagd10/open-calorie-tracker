#!/usr/bin/env bash
# Runs the finding regression tests in <repo>.
cd <repo> || exit 2
echo "== HEAD $(git log --oneline -1)"
echo "== \$ (cd packages/shared && pnpm exec vp pack && pnpm exec vp test run --reporter=verbose src/mcp.spec.ts)"
(cd packages/shared && pnpm exec vp pack >/dev/null && pnpm exec vp test run --reporter=verbose src/mcp.spec.ts)
echo "== \$ (cd apps/api && pnpm exec vp test run --reporter=verbose test/connection-regressions.e2e-spec.ts)"
(cd apps/api && pnpm exec vp test run --reporter=verbose test/connection-regressions.e2e-spec.ts)
echo "== \$ (cd apps/web && pnpm exec vp test run --reporter=verbose test/connections.e2e-spec.ts -t '^#')"
(cd apps/web && pnpm exec vp test run --reporter=verbose test/connections.e2e-spec.ts -t '^#')
