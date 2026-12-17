# OAuth HTTP adapter

Mount the middleware after configuring Express trust proxy and before Nest initializes its
body parsers. The API registers both OAuth and MCP in read, append and granular modes. Both stay off by default. Only the listed paths and HTTP methods
are accepted. All URLs come from the configured origin and the registered client profiles.

The consent page has the clean URL `/connect` and rejects query parameters. Its HTML uses
`Referrer-Policy: same-origin`. In Chromium, `no-referrer` on a page with a native form
makes the browser send `Origin: null` when submitting the form. A same-origin policy
preserves the exact origin check and sends only the clean path to this same server.
The form rejects absent, opaque and different origins. It also requires the intent cookie
and matching CSRF value. The consent form allows only `form-action 'self'`. An accepted
or declined decision answers 200 from `/connect`, clears the intent cookie, and continues
to the client with a refresh and a link. That page uses `form-action 'none'` and
`Referrer-Policy: no-referrer`, so the authorization code is not a form navigation and
is not sent as a referrer. Redirects and every other response use `no-referrer`.
Local HTTPS tests verified the simulated client callback received no Referer header.

Each API process limits traffic to 120 requests per IP and 600 requests per client in a
minute. Each limit tracks up to 4,096 keys. When full, it rejects new keys until a window
expires. URL-encoded request bodies and authorization queries are limited to 16 KiB.

## Mode changes

When starting in read mode, the API retires grants, pending approvals and unfinished
requests that include write permission before accepting requests. Read-only connections
remain valid. Switching back to append mode requires a fresh approval to log food.
Turning the endpoints off leaves connection management available to the owner. During
an emergency, keep the endpoints closed and revoke all affected connections separately.

Granular mode advertises one scope per operation. A client can also request the previous
read and append scopes separately. Mixing both formats is invalid. The owner must select
at least one requested operation. Offline access only permits renewal. A restart in read
or append mode retires every granular connection, pending approval and unfinished request.
