# Run Better Auth inside the tracker API

This prototype runs an OAuth provider and the existing Nest MCP tools in one
process. Both use the same SQLite file. The production entry point stays unchanged.

## Start a local instance

Run these commands from the repository root with Node 26 and Bash. Use a new
private directory outside the repository. Choose an alphanumeric username and
a password of 8 to 128 characters.

```bash
pnpm install --frozen-lockfile
export OCT_DATA_DIR="$HOME/.local/share/oct-nest-prototype"
read -rp 'Username: ' username
read -rsp 'Password: ' password
echo
OCT_NEW_USERNAME="$username" OCT_NEW_PASSWORD="$password" pnpm --filter oct-nest-prototype start
```

The server prints the public client ID and resource URL. It listens on
`http://127.0.0.1:5320/v1/mcp`. Register the client in your local OAuth test
tool with authorization code, PKCE S256, and the scopes `daily-log:read` and
`offline_access`. The default redirect is `http://127.0.0.1:5320/callback`.
For a different client, set `OCT_CALLBACK` to its exact HTTPS redirect on
the first start and every subsequent start.

Stop with Ctrl+C. Clear the bootstrap password and restart with the same data
directory. This reopens the original account, grant and signing keys.

```bash
unset password
pnpm --filter oct-nest-prototype start
```

To start from an existing single-account OCT instance, first stop that instance.
Copy its SQLite database into a fresh private directory as `tracker.db` with
mode 0600. Never point this prototype at live data. If the copy contains API
keys, supply the original encryption secret via `OCT_SOURCE_API_KEY_SECRET`
for the first start. Omit the new account variables. Existing web JWTs from
the source installation need a new login.

## Inspect the stored data

The directory must have mode 0700. Back up both files together while stopped.

- `tracker.db` contains OCT's tables and the Better Auth schema. On first
  start, Better Auth runs its SQLite migrations. `octBinding` links the integer
  OCT owner in `users` to `user`, `account` and `oauthClient`. The account
  stores a provider reference to OCT. Only OCT stores the password hash.
  Better Auth stores sessions in `session`, consents in `oauthConsent`,
  keys in `jwks` and refresh grants in `oauthRefreshToken`. Signed access
  JWTs verify against those keys without a per-token row.
- `secrets.json` holds the Better Auth, tracker JWT and API encryption secrets.
  The server uses OCT’s salted Argon2id verifier to check the secrets. It checks the owner and callback bindings before
  it listens. Keep both files private.

## Verify a process restart

Stop any instance on port 5320. Run the disposable browser probe.

```bash
pnpm --filter web exec playwright install chromium
CONSENT_PNG=/tmp/nest-consent.png pnpm --filter oct-nest-prototype probe
```

The probe creates the verification user in a temporary directory. It checks
discovery, rejects an invalid token, signs in through OCT, denies consent,
then grants access and obtains tokens. It stops the server, checks SQL rows
and foreign keys, and starts a new process. It reuses the session and grant
without prompting, checks the original login JWT and API key, reads the daily
log with the original OAuth token, rejects a write and rotates the refresh token.

Set `OCT_PROBE_DIR` to an empty private directory to retain the test databases
and secrets. Set `OCT_PROBE_DB` to the absolute path of a stopped verification
fixture with the seeded account and no API keys. The probe copies it before
use. Set `OCT_DAY` to a date in YYYY-MM-DD format or leave it unset for today
in America/New_York.

## Limits

This is a loopback experiment for one account and one preconfigured client.
It does not expose public registration or an HTTPS issuer. It has no automated
ChatGPT or Claude connection. The browser exchanges a login JWT for a Better
Auth session. The production web app keeps that JWT in an HTTP-only cookie.
The existing `McpService.serverFor` restricts OAuth access to the daily log.
Existing tracker keys and signed tracker tokens go to the original controller.
