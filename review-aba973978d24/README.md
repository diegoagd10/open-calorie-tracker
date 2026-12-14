# P07 · Resolve the current web session in Nest

The starting point 1542e0f combines P06 and P02. The pre-change probes and red commit precede the implementation. The baseline video was recaptured on a detached checkout of that exact commit through the P02 frame filter. The two clips exercise the diary and settings. The session probe resets a separate private instance so it can also check an empty database.

Compare probes/compat-before.json and probes/compat-after.json. Only the web credential authenticated. A raw key, an API JWT and an invalid token stayed anonymous. Every endpoint returned a no-store response without setting a cookie. Logout succeeded twice and once without credentials.

The manual provider acknowledges logout. Copied JWTs can remain valid until expiry. The browser cookie was checked independently after logout.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
