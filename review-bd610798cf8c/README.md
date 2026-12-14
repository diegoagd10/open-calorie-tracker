# P19 · Private issuer and reader

The three test files in the test-only commit recorded 23 failures and 19 passes. The same files passed all 42 cases after implementation. Eleven additional checks exercised the real SDK and SQLite. They covered provisioning interruptions, restarts, a mismatched reader, a missing resource binding, disabled readers and private endpoints. The full API suite passed 878 tests. The extra schema projection test brought statement coverage from 94.87% to 95.94%.

The local p95 medians were 0.088 ms for a connection lookup, 1.900 ms for introspection and 0.221 ms for disconnect. The samples are in [the performance report](probes/after-perf.json). The recordings exercise ordinary application behavior while the issuer is off.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
