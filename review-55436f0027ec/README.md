# P29 · Claude connector rehearsal

Read the bowl of oatmeal with the public client profile. A deletion request is refused. The simulated client renews its access, then the owner disconnects it from Settings. The live Claude trial was skipped at the user’s request.

The focused recording in focus-ui pairs a local client with the real diary in Chromium. The client panel displays results from a loopback Nest server. Hosted acceptance remains open for both account types.

The baseline and revised app recordings exercise the same unchanged diary. The additional local recipe records breakfast and owner settings. Both fresh and migrated simulations use two local client profiles. Check compat-fresh.json and compat-migrated.json for cancellation, reduction of permissions, password rotation, restart, grant renewal and revocation. Compare perf-before, perf-after and perf-main for timings.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
