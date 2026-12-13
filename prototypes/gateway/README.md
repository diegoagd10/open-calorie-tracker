# Read the daily log through a persistent OAuth gateway

This prototype lets a separate Better Auth process authorize one OCT tool. OCT keeps its own authentication, data and SQLite schema. The gateway listens on `127.0.0.1:5310`.

## Run the gateway

Install dependencies from the repository root as described in the [project README](../../README.md). Start OCT and create an API key for the account you want to connect.

Set these environment variables outside the repository.

| Variable             | Value                                                                                                                                                     |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OCT_DATA_DIR`       | Absolute path to a dedicated local directory. The gateway creates it if missing. A pre-existing directory must belong to you and allow only owner access. |
| `OCT_API_KEY`        | The OCT account's API key.                                                                                                                                |
| `GATEWAY_PASSWORD`   | A separate gateway password of at least 16 characters.                                                                                                    |
| `BETTER_AUTH_SECRET` | A stable random secret. Generate it once with `openssl rand -hex 32`.                                                                                     |

Run `node prototypes/gateway/start.ts 5111`. Replace `5111` with the local OCT API port. An optional second argument sets one exact HTTPS callback URL. The default is `http://127.0.0.1:5310/callback`.

The process prints the MCP URL and public client ID. Use the authorization code flow with S256 and request `daily-log:read offline_access` for that MCP URL. The gateway password signs you in to the single gateway account.

Restart with the same command and environment. Keep the directory and secret safe between launches. A different key, API URL, callback, password or secret prevents startup. This prototype has no rotation workflow. Use a fresh directory to authorize a new upstream credential.

## Inspect persistence

The first launch runs Better Auth migrations in a private staging directory. It registers the owner and client, ends the setup session and links the completed SQLite file into place without replacing an existing database. Later launches reopen `$OCT_DATA_DIR/gateway.db` with schema version 1.

Better Auth stores the password hash in `account`, sessions in `session`, signing keys in `jwks` and grants in `oauthClient`, `oauthConsent` and `oauthRefreshToken`. Access tokens are signed JWTs. The single `gatewayBinding` row identifies the user and client and binds them to the API address, upstream key and redirect using Better Auth’s salted password verifier. The gateway never stores the OCT key in SQLite. Protect the database as a credential.

## Verify a restart

Use a disposable OCT instance with the seed account. Install Chromium as described in the project README. Run these commands from the repository root.

```bash
C=.claude/skills/verify-open-calorie-tracker/control-oct.ts
$C up --docker --url http://localhost:5110
OCT_DAY=2026-12-13 CONSENT_PNG=/tmp/gateway-consent.png node prototypes/gateway/probe.ts 5111
$C down --url http://localhost:5110
```

The probe creates a temporary OCT API key and removes it on exit. It checks discovery, login, consent, denial and PKCE in Chromium. It stops the gateway process, checks persisted IDs and restarts from the same database. It verifies the old bearer token, silent authorization using the saved session and consent, a fresh login, refresh rotation and code replay rejection. The only listed tool must be `get_daily_log`. Its output must match REST for the same date in New York. The probe also tries a raw API key, an invalid token, a batch and a write.

Set `OCT_PROBE_DIR` to an empty private directory to retain the verification database for local inspection. The probe discards its temporary secrets. Use the standalone command for a reusable gateway.

## Limits

The [Better Auth MCP plugin](https://better-auth.com/docs/plugins/mcp) checks the token issuer, audience and read scope. The gateway checks the subject and client. It forwards allowlisted JSON-RPC messages to OCT with a server-held key that also permits writes. A production version needs a restricted upstream credential.

This prototype uses one pre-registered client and a separate gateway login. It runs on loopback and has only been tested with local clients. The probe does not connect to hosted ChatGPT or Claude.
