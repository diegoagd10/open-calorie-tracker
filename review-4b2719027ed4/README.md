# P26 · One food entry per delegated request

[Before](probes/compat-before.json), neither OAuth profile could write. [After](probes/compat-mcp.json), each synthetic client sent concurrent requests with the same UUID and different serving sizes. Both replies identified one entry, confirmed through the diary and the serving size catalog. A retry after deletion left the entry deleted. Revoked credentials returned HTTP 401. [Read-only access](probes/compat-mcp-read.json) still exposes two tools and refuses creation.

[The initial tests](tdd/red.log) failed 12 cases. The test hashes match the [first passing run](tdd/first-green.log). The [final run](tdd/green.log) repeats the 18 cases after glossary naming changes. A [controlled mutation](tdd/log-once-negative.log) showed the real replay detecting a delayed retry after a disconnect. The original source hash was restored.

[Write timing](probes/after-perf.json) covers both profiles. The run saved 720 new entries, 720 serving sizes and 720 normalized keys. Another 360 retries added nothing. No request failed. The highest median p95 was 8.92 ms against a 250 ms budget. [Read timing](probes/perf-read.json) peaked at 9.19 ms for initialization, tool discovery and lookup. The [comparison](probes/perf-comparison.json) includes the original API-key endpoint.

The OAuth profiles and HTTP server ran locally with signed fixtures. The before and after clips exercise the existing application with OAuth disabled. The focused clip pairs a local OAuth test client with the live diary. Hosted connector acceptance remains a separate check.

A concurrent workspace build interrupted the first browser run while rebuilding the shared library. The dependency trees were separated and the entire verification suite repeated from a frozen install on the same commit. Browser retries then exposed intermittent page-readiness failures and a Chromium network-change error on localhost. The final run used the original browser configuration with local network changes paused.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
