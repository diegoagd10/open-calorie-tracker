# P03. Keep previously issued keys usable

The baseline uses ebff917 and the candidate uses f15176b. A consumer that imports AuthModule could not inject the key service at the test-only commit 567bca8. The final implementation exports that service. The service file moved unchanged.

The continuity reports follow an encrypted key created on P01 into a separate copy opened by P03. The test exercises direct MCP access, checks the timestamp through Settings, deletes the key and verifies 401. The K probe compares exchange and water reads with main. The Settings feature ran separately from the video.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Capture stops before the key appears and resumes after the dialog closes. Gray bars hide key previews. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
