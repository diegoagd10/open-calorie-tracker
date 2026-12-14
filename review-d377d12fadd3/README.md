# P31 · Require a native web session

The [failing test run](tdd/red.log) and [first passing run](tdd/first-green.log) use the same two test files. The [commit history](tdd/history.log) links the two SHA values to each file hash. The [final run](tdd/green.log) records the implementation commit. The [LoginLock mutation](tdd/lock-contrast.log) was reverted before the verification run.

The focused recording puts a local verification client beside the real diary. The first two scenes run on [the previous version](probes/compat-before.json), the last two on [the retirement candidate](probes/compat-after.json). A controlled API clock advances through the exact expiry. A separate synthetic account then tries a valid unexpired cookie from the cutover date and signs in again with the existing password. Credential entry is omitted.

The [continuity drill](probes/compat-retirement.json) reopens one SQLite file on the previous, candidate and rollback versions, preserving the original conversion marker, native sessions and both active local OAuth connections. It checks a raw API key, an earlier scoped JWT and a fresh exchange on the original MCP endpoint. The two local clients each read the same entry on delegated MCP with their respective permissions. Credentials stay confined to their own endpoints.

The [late-upgrade drill](probes/compat-late.json) starts on main, rejects a direct jump and follows the P14 bridge and offline conversion on disposable data. Both earlier web JWTs require a fresh login. The original owner and an inactive owner both retain access to their own data. Password changes, restart, a newly seeded account and a separate empty installation all pass.

The production hold remains in force. These tests provide no proof that 30 days have elapsed on a served installation, that hosted OAuth clients have been certified or that production has migrated.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
