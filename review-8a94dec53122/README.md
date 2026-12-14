# P22 · Live grant checks

[The exchange and revocation exercise](probes/compat-grants.json) used five synthetic owners, two client profiles and file-backed SQLite. It rejected a wrong verifier and wrong audience without replacing an existing grant. A reused refresh token retired its family. Retired credentials stayed unusable after restart. Both profiles finished with zero web sessions, technical sessions, codes, access tokens and refresh tokens.

The formal verifier reached 65 states and replayed 208 steps with the private issuer. [A forced fault](probes/oauth-contrast.log) removed revision advancement and failed on approve, exchange and disconnect. The original source was restored before verification. The test-first commit recorded failures for expired claims and interrupted cleanup. One grant ID assertion was strengthened during lint review. All 19 targeted cases passed on the final commit.

The recordings show the existing application with OAuth off. The SDK fixtures run privately. [Performance comparisons](probes/comparison.json) include separate exchange, refresh and cleanup checks.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
