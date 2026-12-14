# P25 · Delegated meal reads

The test-only commit failed all six new cases and kept 99 existing MCP tests green. The first implementation run passed all 105. One precommit verifier could not import the shared module while coverage was rebuilding it. The complete formal suite passed when rerun after the build and passed again on the committed source.

[Two client profiles](probes/compat-mcp.json) used signed synthetic requests and real HTTP on a loopback server. Each read one breakfast on the requested day and zero entries when the local date changed. The other owner's ID was refused. Neither a new serving size nor a food entry appeared after an unauthorized write. Each revoked token received HTTP 401. The original API-key endpoint still listed 14 tools.

[The timing report](probes/after-perf.json) records initialization, listing and reading for each surface. [The grant comparison](probes/grants.json) covers lookup, introspection and disconnection. The videos show the existing user interface with OAuth disabled.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
