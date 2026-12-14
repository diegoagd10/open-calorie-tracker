# P04. Verify the caller before applying permissions

The test-only commit bc80a99 precedes 192ee27. The API unit tests use signed synthetic tokens. The HTTP tests include a malformed scope, competing headers, and method and class grants. An extra probe reuses a token issued by the reference application on both servers. It checks the status of a forbidden profile request, a water read without the required permission, and a web session presented to MCP.

The baseline is P03. The paired K and M probes compare with the main branch. The recordings exercise the same valid key on MCP and on the token endpoint.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Capture stops before the key appears and resumes after the dialog closes. Gray bars hide key previews. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
