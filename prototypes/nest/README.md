# Run Better Auth inside the tracker API

This throwaway prototype adds OAuth to the existing Nest process. The normal API
entry point and production images stay unchanged.

From the repository root with Node 26, run the following commands.

```bash
pnpm install --frozen-lockfile
pnpm --filter web exec playwright install chromium
CONSENT_PNG=/tmp/nest-consent.png pnpm --filter oct-nest-prototype probe
```

The probe builds the API, starts it on `127.0.0.1:5320`, and opens Chromium. It
checks the MCP challenge and discovery documents. It signs in through
`/v1/login`, denies access, then allows it on a new request. It exchanges the
code with S256 PKCE, lists the tools, reads the daily log, checks that a water
write fails, and rotates the refresh token. It closes the app on completion.

By default the probe creates the test account in memory. To verify a populated
day, set `OCT_PROBE_DB` to the absolute path of a disposable copy of the seeded
verification SQLite database. Nest runs migrations at startup. Never point this
at a live database. Set `OCT_DAY` to a date in YYYY-MM-DD format or leave it
unset for today in America/New_York.

## Limits

Only the local Daily Log Reader client and the fixture account `ana` can use
this flow. The browser exchanges a login JWT for a Better Auth session. The
production web app keeps that JWT in an HTTP-only cookie. OAuth state and keys
live in memory. The prototype registers the client internally and exposes
only the endpoints it exercises. It has no public HTTPS issuer or real ChatGPT
or Claude client registration.

Better Auth checks the issuer, resource, expiry, and read scope. The handler
binds the OAuth subject and client to the fixture, then calls
`McpService.serverFor` with the actual tracker user ID. This keeps authorization
in the existing tool definitions and needs no backend API key. Existing tracker
keys and signed tracker tokens go to the original controller.
