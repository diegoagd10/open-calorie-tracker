# P27 · Review permissions and connect a client

The consent page shows the requested access before sign-in. The recording turns on food logging, removes offline access, returns to read-only and presses Cancel. Recording stops before navigation. Chromium received a 303 response with access denied. Local interception verified the state and issuer, with no code or referrer.

Ten Chromium scenarios over loopback HTTPS covered both client profiles, reduced permissions, one food entry after a retry, cancellation, a failed login, CSRF, competing tabs and Back. Read-only requests added no entries or serving sizes. No web sessions remained after approval. All traffic used synthetic accounts and local client metadata.

The two test files failed nine cases on the integrated P24 and P26 base. The same files passed all 13 cases at the final commit. Startup tests also confirmed that switching to read-only retires write access before opening the API. Temporary shutdown keeps owner disconnection available. Hosted client acceptance is a separate check.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
