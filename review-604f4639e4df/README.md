# P13 · Account conversion rehearsal after updating the PR branch

The parent of the original tests and the new main commit have identical Git trees. This merge keeps the P13 tree byte for byte and carries the original test-first history forward. See the two tree hashes and the six-file comparison in merge-check.json. Only a synthetic account database was exercised. Automatic startup still uses the manual provider.

The original red log shows 17 failed cases on the test-only commit. The first passing run and the new run used the same test file checksum. The new main baseline and the updated PR both exercised the diary, a water entry, the API key flow and MCP. The Docker report in probes/rehearsal.json checks two owners, 10,000 entries, four interrupted updates, the restored copy, passwords and cleanup.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
