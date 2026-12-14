# P01. Preserve login and API key behavior

The app is unchanged between 0bb8403 and ebff917. The original session test helper exposed the complete cookie. The test in 5aaedc5 failed on a synthetic marker. The same assertion passed at ebff917 after the helper returned the cookie flags and lifetime.

The separate mutation increased the API token lifetime by one second in memory. The test caught HTTP 200 where it expected 401 at second 600. The control ran with the original lifetime. See the two configuration files in tdd.

The Auth and Settings recipes ran on fresh instances, separate from the video. The negative commands test redirects after logout and rejection of the previous password. The private transcripts include synthetic credentials on these revisions. This package includes the screenshots and checked status summaries.

The L, K and M probes passed the proposed regression limits. Comparing the same app code at two revisions measures local variation. No speed change is claimed.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Capture stops before the key appears and resumes after the dialog closes. Gray bars hide key previews. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
