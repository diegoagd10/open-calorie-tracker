# Read the daily log through an OAuth gateway

This throwaway prototype runs Better Auth on the loopback interface. It tests whether a separate process can grant read access to one MCP tool while OCT keeps its current authentication and SQLite schema.

## Run the browser probe

Use a disposable verification instance with the seed account. From the repository root, install dependencies and Chromium as described in the [project README](../../README.md). Then run the following commands.

```bash
C=.claude/skills/verify-open-calorie-tracker/control-oct.ts
$C up --docker --url http://localhost:5110
OCT_DAY=2026-12-13 CONSENT_PNG=/tmp/gateway-consent.png node prototypes/gateway/probe.ts 5111
$C down --url http://localhost:5110
```

The argument is the OCT API port. The probe creates a temporary API key and removes it on exit. It compares OCT's original 401 with the gateway challenge, follows discovery, signs in and tries both consent decisions in Chromium. It checks PKCE rejection, code exchange, refresh token rotation and code replay. The only listed tool must be `get_daily_log`. Its output must match the REST response for the same date in New York. The probe also tries a raw API key, an invalid token, a batch and a write.

## Run the gateway separately

Set `OCT_API_KEY` to an API key for the disposable account. Set `GATEWAY_PASSWORD` to a fresh gateway password of at least 16 characters. Run `node prototypes/gateway/start.ts 5111`. An optional second argument sets one exact HTTPS callback URL. The default callback is `http://127.0.0.1:5310/callback`.

The command prints the MCP URL and the pre-registered public client ID. Use the authorization code flow with S256 and request `daily-log:read offline_access` for that MCP URL. Restarting the process discards all Better Auth data and signing keys.

## Limits

The gateway checks the token issuer, audience, subject, client and read scope. It forwards allowlisted JSON-RPC messages to OCT with a server-held key. That key has write privileges, so the gateway must enforce read access on every call. The separate login represents one demo account. A production version needs persistent authorization records and a restricted upstream credential.

The [Better Auth MCP plugin](https://better-auth.com/docs/plugins/mcp) handles OAuth. OCT still handles MCP transport. The client runs locally. This setup does not test hosted ChatGPT or Claude and must stay on loopback.
