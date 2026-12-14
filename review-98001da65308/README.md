# P21 · Private consent and owner checks

The test-only commit adds the owner, consent and callback tests. It failed with the owner method and consent modules missing. All 40 cases passed after implementation. The separate callback rehearsal reproduced a rejected callback leaving a code behind. It now removes only the failed approval. The LoginLock replay alternates sign-in and consent across one shared set of reservations. Removing the in-flight count caused that replay to fail before the code was restored.

[The in-process exercise](probes/consent-proof.json) uses the compiled SDK with synthetic client profiles on converted and fresh SQLite databases. For each pair it checked cancellation, tampering, callback integrity, strict permissions, private HTTP 404, zero residual web sessions, S256 exchange and refresh. These checks do not involve hosted client accounts.

The videos show the unchanged public application with authorization disabled. The startup, decision and token paths run privately. The [timing samples](probes/after-perf.json) include owner verification and closing the temporary session.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
