# Connect to a meal assistant

Owners choose whether Claude or ChatGPT can read meals, stay connected or log new food entries. A fresh installation keeps connectors off. Owners can still remove existing connections from Settings.

## Sub-features

- `discovery` publishes the configured issuer and the single MCP resource only while OAuth is enabled.
- `consent` shows requested permissions, the callback and replacement behavior before sign-in. Reading is required. Logging food starts unchecked.
- `disconnect` lets owners remove an existing approval even while new connections are disabled.
- `downgrade` retires write access and pending write approvals before a read-only API opens. Restoring write support requires reconnecting.

## How to get to it (user POV)

- Start from the client’s Connect action. Review the permissions on the clean OCT page. Choose Cancel to decline without signing in.
- Choose Continue to sign in, then confirm the connection with your OCT username and password.
- Open Settings in OCT to see current connections and disconnect a client.

## Driving it with control-oct

Use a fresh seeded instance in the default `off` mode. Run `doctor` first. These empty POSTs check that disabled exchange, revocation and MCP routes are absent. They create no credentials.

```bash
C=.claude/skills/verify-open-calorie-tracker/control-oct.ts
$C login
$C snapshot
$C screenshot oauth-diary.png
$C api GET /.well-known/oauth-protected-resource
$C api GET /.well-known/oauth-protected-resource/mcp
$C api GET /.well-known/oauth-authorization-server/api/auth
$C api GET /api/auth/oauth2/authorize
$C api GET /connect
$C api POST /api/auth/oauth2/token --body '{}'
$C api POST /api/auth/oauth2/revoke --body '{}'
$C api POST /mcp --body '{}'
$C click link "Settings"
$C snapshot
$C screenshot oauth-settings.png --mobile
$C api GET /v1/settings/connections
```

All eight connector requests must return 404. The final Settings request must return 200 with `enabled` false and an empty `connections` array. The screenshots show the diary and the owner’s Settings with no empty connector section.

Run `pnpm --filter api exec vp test run test/mode.e2e-spec.ts test/oauth-http.e2e-spec.ts test/oauth-flow.e2e-spec.ts` with dependencies installed. The tests create isolated SQLite fixtures for read and append modes and exercise simulated client metadata, authorization, token exchange, renewal and removal. They use no hosted client account.

## Gotchas

- Do not enable connectors on a shared installation for this recipe. The local fixture does not establish compatibility with hosted accounts.
- Never record credentials, consent submissions or callback URLs. Keep live credentials and the issuer database outside evidence.
- On the clean consent page the same-origin referrer policy allows a native form to send its exact Origin. Redirects send no referrer.
