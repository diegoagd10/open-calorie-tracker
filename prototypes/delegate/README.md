# Try a separate Better Auth issuer for MCP

This throwaway prototype runs two HTTP servers on loopback in one Node process.
Better Auth on port 5330 owns its own user, signing keys, consent, and refresh tokens in memory.
A local instance of the built Nest API on port 5331 verifies the access token through the issuer's HTTP JWKS endpoint.
The launcher installs middleware only on this instance. The production entry point stays unchanged.

## Run the probe

From the repository root, use the pinned Node and pnpm versions.

```bash
pnpm install --frozen-lockfile
pnpm --filter web exec playwright install chromium
pnpm --filter api build
CONSENT_PNG=/tmp/delegate.png node prototypes/delegate/probe.ts
```

Chromium signs in to the issuer, denies access, then approves a fresh request.
The probe checks discovery and exchanges a code with PKCE S256.
Only `get_daily_log` should appear. The log read should report the water total.
A write, an altered token, and a replayed code should fail. A rotated refresh token should yield a usable access token.
The process then stops both servers.

The default tracker uses an empty in-memory database. To compare the result with a verification run, set
`OCT_PROBE_DB=file:/absolute/path/to/copy.db` to a **disposable copy** of a seeded test database with user `ana`.
Set `OCT_DAY=YYYY-MM-DD` for the New York calendar day. The API runs migrations on startup.
Use `CDP_URL` only with a local verification browser. The probe opens a fresh context.

## What this proves

The resource pins the issuer, subject, client, token type, and audience. It maps that one subject to the
local account and narrows the grant to `daily-log:read`. A five-second internal JWT lets the existing
MCP controller enforce its tool rules. The external client never receives the internal JWT.
Existing API keys and scoped OCT JWTs still go to the controller.

The issuer pre-registers a public test client. Set `OCT_CALLBACK=https://example.invalid/return`
to try an exact HTTPS redirect URI. Playwright intercepts the redirect locally.
This tests the protocol with a simulated client. It does not connect to ChatGPT or Claude.
A deployed version would need public HTTPS endpoints, durable issuer storage, and a trusted mapping
between external subjects and local accounts. Offline verification accepts a signed token until it expires.
