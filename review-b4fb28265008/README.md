# P23 · Testing OAuth over HTTPS

The test-only commit recorded eight failures and one passing off-mode case. The final run passed those nine cases and the additional client flow and rate-limit checks.

The [HTTPS Chromium report](probes/browser.json) covers cancellation and approval for both profiles plus a displaced tab. Local interception kept final callbacks inside the test. The [referrer experiment](probes/policy-comparison.json) shows why the clean consent page uses a same-origin policy. The exact origin reached the local form handler, and no referrer reached the simulated callback.

These checks use local client metadata and synthetic owners. The recordings show public application behavior while OAuth is off. Credential forms and callback URLs are excluded from published frames.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
