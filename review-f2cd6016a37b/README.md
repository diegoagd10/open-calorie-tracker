# P12 · Native sessions and password changes in isolation

The raw SDK observations are booleans from an isolated experiment. At the exact expiry instant the SDK returned the session. With an injected deletion failure the SDK reported successful logout even though the credential still worked. The provider checks the boundary itself and re-reads after logout. The behavioral tests cover both cases.

The test-only commit is f081f61. The green run is f2cd601. The private comparison covers the real SDK in a converted fixture. The normal browser recordings cover the running manual app. The LoginLock replay uses the same limits for the manual provider, native provider and test double.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
