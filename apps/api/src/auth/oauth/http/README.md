# OAuth HTTP adapter

Mount the middleware after configuring Express trust proxy and before Nest initializes its
body parsers. The test bootstrap opts in explicitly. Only the listed paths and HTTP methods
are accepted. All URLs come from the configured origin and the two client profiles.

The consent page has the clean URL `/connect` and rejects query parameters. Its HTML uses
`Referrer-Policy: same-origin`. In Chromium, `no-referrer` on a page with a native form
makes the browser send `Origin: null` when submitting the form. A same-origin policy
preserves the exact origin check and sends only the clean path to this same server.
The form rejects absent, opaque and different origins. It also requires the intent cookie
and matching CSRF value. Redirects and every other response use `no-referrer`.
Local HTTPS tests verified the simulated client callback received no Referer header.

Each API process limits traffic to 120 requests per IP and 600 requests per client in a
minute. Each limit tracks up to 4,096 keys. When full, it rejects new keys until a window
expires. URL-encoded request bodies and authorization queries are limited to 16 KiB.
