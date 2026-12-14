# P08 · Resolve a browser session without decoding the cookie

Compare session-before and session-after. A loopback proxy counted requests to the real Nest API, returned 503 for an outage, then translated one opaque credential into a real session to simulate the next provider. The proxy recorded only the credential category. All other page interactions used production builds with synthetic data.

The step reports include the cookie attributes, browser Back after logout, API outage, retry and remote logout failure. The video excludes login, registration, redirects and credentials. The separate app videos use the normal API path. The first implementation rendered a retry screen with HTTP 200. The tests caught that mismatch. The final response returns 503 directly.

P07 must be deployed and verified before Next switches to this contract.

The rollback recording in session-rollback uses the preceding Next build against the new Nest API. The session count applies to each requested page. Following a redirect loads a second page.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
