# P24 · Managing connected apps

The first clip shows Settings on P23 with two grants on a disposable owner account. The API returned 404 and the page had no connection controls. After the change, both grants appear while OAuth is off. Removing Claude twice leaves only ChatGPT after reload. A repeated delete of an older grant also leaves its replacement active.

The private HTTP fixture exercises each provider through the real Nest consent and token routes with local metadata and test signing keys. ChatGPT can refresh after the owner disconnects Claude. The browser fixture starts with synthetic approvals in SQLite. No hosted accounts were connected.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
