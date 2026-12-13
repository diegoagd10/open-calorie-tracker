# Run a separate Better Auth issuer for MCP

Two loopback HTTP servers share a launcher. Better Auth on port 5330 owns the OAuth credentials and grants.
The Nest API on port 5331 fetches the issuer's public keys over HTTP. The launcher installs middleware
only on this instance. The production entry point and migrations stay unchanged.

From the repository root, use the pinned Node and pnpm versions.

```bash
pnpm install --frozen-lockfile
pnpm --filter api build
```

## Start a persistent instance

Choose an absolute, private data directory outside the repository.
Generate a master secret once. Store it in your secret manager before starting the server.
Losing it prevents reopening the binding and reading encrypted keys.

```bash
export OCT_DATA_DIR="$HOME/.oct-delegate"
export OCT_MASTER_SECRET="$(openssl rand -hex 32)"
read -rp 'Tracker username> ' OCT_USERNAME
read -rsp 'Tracker password> ' OCT_PASSWORD
read -rp 'Issuer email> ' DELEGATE_EMAIL
read -rsp 'Issuer password> ' DELEGATE_PASSWORD
export OCT_USERNAME OCT_PASSWORD DELEGATE_EMAIL DELEGATE_PASSWORD
node prototypes/delegate/server.ts init
```

Use distinct passwords. The tracker accepts 1 to 32 letters or digits for its username.
Each password must contain 8 to 128 characters. The issuer registers one public OAuth client.
By default its callback is `http://127.0.0.1:5333/return`. For an exact HTTPS callback,
set `OCT_CALLBACK` before initialization and keep the same value on every start.
The server prints JSON with the public client ID and resource URL.

Initialization creates a tracker account in a new database. To use existing test data, first copy
a stopped tracker database without API keys to `$OCT_DATA_DIR/oct.db`. The launcher verifies the
existing password before it creates the issuer. A wrong password lets you retry `init` with the correct
one. If a partial setup already created `issuer.db`, keep the files for diagnosis and initialize a
fresh directory from the original tracker copy.

After stopping the server, restore the same directory, master secret and callback. Restart without
the bootstrap credentials.

```bash
unset OCT_USERNAME OCT_PASSWORD DELEGATE_EMAIL DELEGATE_PASSWORD
node prototypes/delegate/server.ts
```

## Check persistence

```bash
pnpm --filter web exec playwright install chromium
CONSENT_PNG=/tmp/delegate.png node prototypes/delegate/probe.ts
```

The probe uses temporary SQLite files. Chromium denies access and then approves a new request.
Playwright intercepts the callback locally. The probe exchanges a code with PKCE S256, reads the daily log,
and checks rejection of a write and an altered token. It stops the process, launches a new one,
and compares SQL row IDs, session, client, public keys, and permissions. It checks old credentials,
refresh rotation, code replay rejection, and consent reuse on a fresh login.

Set `OCT_PROBE_DIR` to a new private directory to keep both databases for inspection.
The probe generates its own secret and discards it on exit.
Set `OCT_PROBE_DB=file:/absolute/path/to/copy.db` to copy a verification fixture with user `ana`,
the verification password, and no API keys. Use `OCT_DAY=YYYY-MM-DD` for the New York calendar day.
Use `CDP_URL` only with a local verification browser. The probe opens a fresh context.

## Storage and limits

Keep both SQLite files together. The current user must own the directory with mode 0700 and files with mode 0600.

- `issuer.db` uses Better Auth's SQLite migrations. Schema version 1 stores users, credential accounts,
  sessions, signing keys, OAuth clients, resources, consents, and refresh tokens.
- `oct.db` holds tracker data and one `delegate_link` row. An HMAC binds the issuer subject and client
  to the local account ID, username, callback, issuer, and resource. The launcher rejects a mismatched
  binding or master secret. Separate derived keys protect the issuer, tracker JWTs, and API keys.

The resource checks the issuer, subject, client, token type, audience, and scope. It narrows each
grant to `daily-log:read` with a five-second internal JWT. The existing MCP controller enforces the
tool permissions. Existing local API keys and scoped tracker JWTs still go to that controller.

This prototype uses a simulated client. It has no public HTTPS endpoints or live ChatGPT or Claude connection.
Offline signature verification accepts previously issued access tokens until they expire.
