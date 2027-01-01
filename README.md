# Open Calorie Tracker

Experimental restart: Next.js + Vite+.

```sh
pnpm install
pnpm dev     # http://localhost:3000 opens the log of the current day
pnpm check   # Vite+ format, lint and type check
```

## Connect a self-hosted Hermes Agent gateway

Hermes Agent v1.1.2 skips automatic client metadata discovery in its dashboard flow. Give it an explicit public client ID. The tracker matches that ID locally and accepts one HTTPS callback. It never fetches the ID or opens dynamic registration.

1. Set `BETTER_AUTH_URL` to the tracker's existing public HTTPS address. Set `HERMES_DASHBOARD_URL` on the tracker to the trusted public dashboard base, for example `https://gateway.example.com/hermes`. Include any reverse proxy path prefix. Omit credentials, query, fragment and trailing slash. Restart the tracker.
2. Set `HERMES_DASHBOARD_PUBLIC_URL` on the remote gateway to the same dashboard base so the browser returns to the public address. The proxy must route the callback to Hermes. Both Desktop and Mobile must be able to reach it.
3. Merge this entry into the gateway profile's `config.yaml`, replacing both example addresses. Keep the server name `calories`. Omit `client_secret`, `redirect_port` and any override for `redirect_uri`.

```yaml
mcp_servers:
  calories:
    url: https://calories.example.com/mcp
    auth: oauth
    oauth:
      client_id: https://gateway.example.com/hermes/oauth/mcp-client
      scope: 'water:read offline_access'
```

4. Reload the gateway configuration and choose **Authorize** for **calories** through the remote dashboard. Sign in to the tracker, check the return host and permissions, then allow access. The exact callback in this example is `https://gateway.example.com/hermes/api/mcp/oauth/callback/calories`. The client ID is a local identifier and needs no web route.
5. With Desktop and Mobile on the same gateway profile, ask each to read today's water log. Only `get_water_log` should be available. To add permissions, request the needed scopes from the tracker’s MCP discovery response and authorize again. Keep `offline_access` for refresh tokens.

Manage Hermes Agent under **Settings → Hermes Agent**. Disconnect before changing gateways to revoke the old grant. Removing `HERMES_DASHBOARD_URL` and restarting blocks Hermes MCP access but leaves stored consent in place.

## Connect Grok Bot

Grok Bot signs in with Cursor's published client metadata. The tracker matches `https://cursor.com/oauth/mcp-client.json` locally and accepts the callbacks in that document. It never fetches the ID or opens dynamic registration. The consent screen names the app Cursor.

1. Set `BETTER_AUTH_URL` to the tracker's existing public HTTPS address and restart the tracker. The MCP address is that origin plus `/mcp`.
2. In Grok Bot, open **Connect apps**, choose **Add a custom connector**, set Type to **Remote HTTPS**, and enter the MCP address. Leave Client ID empty so Grok Bot can use Cursor's published client.
3. Choose **Authorize**. Sign in to the tracker, check that you will return to `www.cursor.com`, `grok.com` or `localhost`, then allow access.
4. Ask Grok Bot to read today's water log. Manage the connection under **Settings → Grok Bot**. Disconnect there to revoke the grant at once.
