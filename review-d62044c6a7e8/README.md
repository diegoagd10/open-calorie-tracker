# P02 verification

The old recorder wrote the synthetic query value to all five transcripts. The new recorder kept the HTTP result and route and wrote the value to none. Both test commits precede their fixes in [the test history](tdd/README.md).

## Recordings

The [before](before/app.mp4) and [after](after/app.mp4) recordings follow a seeded user through the diary, a water entry, and API key use and revocation. Both exclude the full key. A mask covers the partial preview in the revoke dialog. The [guarded recording](after/guarded.mp4) contains only frames accepted by the new recorder. The [marker check](after/canary.json) verifies the skipped screens separately.

The public transcript records each denied screenshot as an expected command failure. Failed login and redirect checks are deliberate too. The [transcript audit](after/transcript-audit.json) includes the screenshot digests and HTTP statuses.

## Timing

The V probe runs doctor and an authenticated profile read in sequence. It starts a fresh transcript for every pair. A run must pass every doctor check, verify the seeded profile and read both recorded commands back from disk. Application startup is outside the timer. Node process startup, browser attachment, login checks, and file I/O are inside it.

The [initial baseline](v-before.json) used the unchanged checkout. Five [alternating runs per version](v-alternating.json) used the same running app and the original and current verification tools. The medians were 404 ms before and 401 ms after. The ranges overlap. Both meet the budget. These results do not establish a speedup.

## Regressions

The [project checks](checks/checks.txt), [coverage](checks/coverage.log), [web tests](checks/web.log), [formal checks](checks/formal.log) and [ESLint comparison](checks/eslint.json) cover the final revision. The [feature checks](after/features/) used a fresh instance per recipe.

## Replay the V probe

Use two installed checkouts on the same machine. Use revision `0bb8403` for the original tools and `d62044c` for the current tools. Place [probe.cjs](probe.cjs) outside both checkouts and link a directory named `base` next to it to the original checkout.

In the current checkout, export `OCT_URL` for a fresh verification instance. Run `up`, `doctor` and `login` with the seed user. Run `node /path/to/probe.cjs baseline-copy candidate`, then `down`. The probe uses temporary transcript directories. It reports whether the generated query marker appeared without printing its value.
