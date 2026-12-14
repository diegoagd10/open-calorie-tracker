# P15 · Move existing accounts only after approval

The test-only commit e990fd3 had eight failures and three controls. The first implementation 802d6c5 passed the expanded 22-case suite. A second browser test in 46d33f5 exposed the encoded cookie mismatch in the verifier. The final revision 0462251 passes that test and the original suite.

The before video comes from P14 56a5e35. Its follow-up 09850e8 changed only the CLI test fixture. The recovery and timing reports use the final P14 image and the final P15 source. P13's conversion SQL matches the promoted migration byte for byte.

Two network-isolated Docker drills used disposable data. The first changed an existing password. The second registered a new owner after conversion. P14 recovered both updated databases, preserved diary access, keys and MCP and rejected the superseded password. No temporary web sessions remained. The five paired launches use 10,000 diary entries per copy. The report separates offline migration from startup.

The synthetic approvals apply only to those disposable copies. A real conversion requires the verified P14 deployment and separate operational approval. Do not proceed to P16 until the deployed version passes an owner sign-in and diary read.

The first full browser run on the final commit had two five-second waits for the Calories group. Both passed when all 614 browser tests ran again without any source or timeout change. Forty isolated SDK sessions also reached the right owner and ended cleanly. The initial timeout cause remains unconfirmed. See tdd/browser-retry.log.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
