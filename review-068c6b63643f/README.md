# P06 · Serialize password changes for each owner

Compare probes/lock-before.json with probes/lock-after.json for the failed-login boundary, competing changes and existing sessions. The two successful changes on the parent became one success and one rejection. The live probe uses a controlled clock and synthetic data. The videos cover the diary, settings, key use and revocation. Password entry stays outside the recording.

The test-only commit is ae7b436. The test hashes in tdd/red.log match tdd/first-green.log. After a test double was typed for ES2023, tdd/green.log recorded another pass on 068c6b6. The formal replay covers each provider with the same bounds.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Capture stops before the key appears and resumes after the dialog closes. Gray bars hide key previews. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
