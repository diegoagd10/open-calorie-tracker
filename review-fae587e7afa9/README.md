# P09 · Retain newer writes during recovery

The before and after recordings show the unchanged diary and settings flows. The recovery change is in the deployment command. Compare tdd/red.log and tdd/green.log to see the same test file against each revision. The older command replaced a newer write with a backup after the schema changed.

The drill uses real SQLite backups, migrations metadata, a recent write and an isolated state directory. It substitutes local functions for container operations and failed health checks. A matching schema permits a healthy rollback without replacing the database. Other cases require a durable maintenance hold and both services stopped. It also tests an interrupted recovery, a missing journal on retry, an old partial restore, an unknown phase, an unhealthy fallback, orphaned rows, a changed migration journal and a changed database mount.

The installed run used an isolated bin directory. It does not establish installation on a deployment target. The startup probe timed five starts per checkout against copies with 10,000 water entries. The actual target installation and integration drill remain operator gates before P10 can deploy.

A second trial used an isolated Docker verification project. The script selected only the two containers owned by that test project. With the web container stopped, recovery restarted both original image IDs. Both health checks passed and the API returned the water entry written since the backup. After adding a table and stopping the web container again, the command kept that table and entry, stopped both services and left the maintenance directory and journal intact. This trial substitutes the local image selection and container lookup, so no registry or deployment host is involved.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
