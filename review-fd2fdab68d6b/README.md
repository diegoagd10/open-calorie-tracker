# P17 · Match the issuer schema and keep the diary readable

Commit b2cf5c3 produced three failing storage checks. The tests examined the table list and attempted client-resource binding and replay protection before any issuer table existed. Commit dae5015 added the pinned SDK checks. All five cases passed with the migration in place, then passed again on fd2fdab after the integration fixture received an explicit internal provisioning source and a transport that refuses network requests.

The SQLite comparison checks column types, nullability, defaults, primary keys, ordered index columns, uniqueness and foreign keys. It normalizes the SDK date declaration to the integer milliseconds used by the adapter. The SDK created and deleted its own identity without creating a web owner. The negative control in tdd shows the real diary replay detecting duplicate writes. The restored source passed all three formal checks.

The upgrade probe started P16 with an already converted synthetic owner, added a diary entry, then read it through P17 and P16 on the same database. P16 rejected an attempt to register a second owner on the initialized fixture, so the probe used the original account. No new public route was mounted. No technical user or session remained. The aggregate report is in probes/compat-issuer.json.

For startup, the paired control named main-startup.json is the preceding API revision f99e9e8 on a fixed converted database, as its rev field records. A pre-cutover main binary cannot serve that database. Each revision started five times on separate copies of the same 10,000 diary entries.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
