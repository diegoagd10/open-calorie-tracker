# P13 · Rehearse conversion without changing startup behavior

The test-only commit extracted the previous fixture and applied it to populated and interrupted cases. Seventeen failures reproduced gaps in the empty-only fixture. The test hashes match the final green run. All SQL is under the test tree. Ordinary startup still serves manual credentials.

The rehearsal inside a local Docker image uses a temporary SQLite database separate from the running app. It exercises backup and restore on a copy, a failed and successful cutover, native login after a restart and explicit session cleanup. It checks every owner against the latest original hash without writing hashes to the report. The timings are local measurements. No production credentials, operational approvals or maintenance window were used.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
