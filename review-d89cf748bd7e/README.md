# P20 · Recognizing Claude and ChatGPT

[The original profile check](probes/public-documents.json) read the public client records. On the final commit, [the compiled issuer](probes/network-proof.json) fetched the two public profiles and accepted each exact client and callback. These were read-only metadata requests. No user account was connected.

The [local comparison](probes/prototype-evidence.md) explains a simultaneous registration failure and the fix. The first test run had 27 failures. All 44 targeted tests passed after implementation. The [grant report](probes/after-grants.json) shows the private SDK flow with local client fixtures and signing keys, including exchange, refresh, audience checks and key rotation. Hosted tests remain separate.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
