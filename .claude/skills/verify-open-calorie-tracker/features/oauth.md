# Connect an MCP client

Owners choose which permissions to grant Claude, ChatGPT, Grok Bot or Grok Bot / Cursor and how long the connection lasts. A fresh installation keeps connectors off. Owners can still remove existing connections from Settings.

## Sub-features

- `discovery` publishes the configured issuer and the single MCP resource only while OAuth is enabled.
- `consent` shows requested permissions, the callback and replacement behavior before sign-in. In read and append modes, food access is required. Granular mode lets the owner select any nonempty subset of the requested tools.
- `disconnect` lets owners remove an existing approval even while new connections are disabled.
- `downgrade` retires write access and pending write approvals before a read-only API opens. Restoring write support requires reconnecting.

## How to get to it (user POV)

- Start from the client’s Connect action. Review the permissions and choose 30 days, 90 days, 1 year or Never. Choose Cancel to decline without signing in.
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

Run `pnpm --filter api exec vp test run test/mode.e2e-spec.ts test/oauth-http.e2e-spec.ts test/oauth-flow.e2e-spec.ts test/mcp-parity.e2e-spec.ts test/delegated-mcp.e2e-spec.ts test/oauth-tokens.e2e-spec.ts test/oauth-public-client.e2e-spec.ts` with dependencies installed. The tests create isolated SQLite fixtures for read, append and granular modes and exercise simulated client metadata, authorization, token exchange, renewal and removal. They use no hosted client account.

The paired clients must list identical input schemas and refuse direct calls outside each selection. The diary must reflect only authorized writes, including food and water logged with Never. Check that a refresh retry within 30 seconds preserves the grant and that reusing a spent token after the deadline retires it. In granular mode, request weight history alone and check that no food access is required. A downgrade retires granular approvals.

For an authorized HTTPS rehearsal, follow [the deployment procedure](../../../../deploy/README.md#rehearse-oauth-over-https) on both an imported owner and a newly registered owner. Use separate synthetic databases. Keep production off.

1. Run `node --test .claude/skills/verify-open-calorie-tracker/compose.spec.ts` with the Compose plugin installed. This renders dummy settings and verifies that the web app and verification stack receive no issuer credentials.
2. Reach the dedicated HTTPS origin from outside the API network on port 443. Check the certificate and exact hostname. Require 401 on `POST /mcp` without credentials, with `WWW-Authenticate` pointing to the configured protected resource metadata. Both resource paths must name the same issuer. The issuer must omit registration and introspection endpoints.
3. Use local client metadata for an offline rehearsal. Complete an S256 flow for each client, including a signed client assertion for ChatGPT. Check reduced access, explicit consent for logging and offline access, renewal, and actual tool access after a reader rotation and restart. Switching to `read` must retire earlier write authority. Switching back must not revive it.
4. Return to `off`. Confirm 404 on the connector surface, then disconnect an existing app in Settings. Recheck on reload. Follow the emergency procedure before retiring an issuer permanently. Capture only mode, status codes, aggregate counts and the application revision.

## Gotchas

- Do not enable connectors on a shared installation for this recipe. The local fixture does not establish compatibility with hosted accounts.
- Never record credentials, consent submissions or callback URLs. Keep live credentials and the issuer database outside evidence.
- On the clean consent page the same-origin referrer policy allows a native form to send its exact Origin. The form posts only to this server. An allowed or declined decision returns a page that continues to the client and sends no referrer.
