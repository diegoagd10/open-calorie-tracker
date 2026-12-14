# P18 · Connection revisions

The test-only commit failed on the absent tables and connection store. The same two test files passed all 18 cases on the implementation. The private SQLite exercise used two handles and 10,001 diary entries. One competing approval won. A stale disconnect preserved it. P17 read the upgraded diary and P18 reopened the surviving connection, retired it and closed the web session.

The recordings exercise ordinary diary and Settings use with OAuth disabled. The connection and restart results are in [the database report](probes/compat-grants.json). Introspection belongs to the next stage. The timings here cover the store and application startup.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
