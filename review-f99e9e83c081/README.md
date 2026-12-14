# P16 · Retire manual web credentials

Commit fd8639b showed one failing cutoff assertion alongside 22 controls. The compiler also caught the ability to sign a web actor. On f99e9e8 the signer takes only an API key actor and every focused test passes. The credential reader rejects web JWTs when the cutoff is missing. Login limits still apply to the active provider.

The additional prior-session clips show the diary and weight view with a reference cookie. The lifecycle reports include the expired-cookie result. They cover an unprepared database, the bridge and offline conversion, an inactive account, an existing and a new session, API keys and MCP, seed, reset, a clean installation and a P15 rollback. All fixtures are disposable copies.

These checks cannot establish the P15 deployment date or a real owner login. Keep the draft on hold until the operator confirms both.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
