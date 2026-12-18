# Deploying Open Calorie Tracker

Production runs on **svc-master**, a UGREEN NAS running UGOS Pro, behind the NAS's Cloudflare
tunnel. The legacy deployer builds images on GitHub. Automatic legacy deployment from `main`
requires passing CI, `DEPLOY_ON_MERGE=true`, and `DEPLOY_TARGET` unset or set to `legacy`.

See [Move production to Temps](temps.md) for the separate cutover and rollback procedure.

## How a deploy runs

1. CI passes on a push to `main` while the repo variable `DEPLOY_ON_MERGE` is `true`, or someone
   runs the Deploy workflow by hand with `check` or `deploy`.
2. `.github/workflows/deploy.yml` confirms the commit is still the tip of `main` and passed CI,
   then pushes `ghcr.io/diegoagd10/open-calorie-tracker-{api,web}:<sha>`.
3. The runner joins the tailnet as `tag:ci` and sends one SSH request, `check` or `deploy <sha>`,
   to `DEPLOY_HOST`.
4. On the NAS the request reaches [`calorie-deploy`](calorie-deploy), installed as
   `~/bin/calorie-deploy`. A deploy pulls the images, backs up the database, switches the
   containers, and rolls back if the new version is unhealthy. `deploy.yml` maps its exit codes to
   messages.

GitHub settings:

- **Environment `production`, secrets:**
  - `DEPLOY_HOST`: the NAS's tailnet IP.
  - `DEPLOY_KNOWN_HOSTS`: the output of `ssh-keyscan -t ed25519 <DEPLOY_HOST>`.
  - `DEPLOY_USER` and `DEPLOY_SSH_KEY`.
- **Repo variables:** `DEPLOY_ON_MERGE`, `TS_OAUTH_CLIENT_ID`, `TS_AUDIENCE`.

The Tailscale policy grants `tag:ci` nothing but `tcp:22` on the NAS.

## The server

Everything lives in `/volume1/docker/calorie` on svc-master:

| Path                          |                                                                                    |
| ----------------------------- | ---------------------------------------------------------------------------------- |
| `docker-compose.yml`          | This repo's file, copied unchanged                                                 |
| `docker-compose.override.yml` | [`svc-master/docker-compose.override.yml`](svc-master/docker-compose.override.yml) |
| `.env` (600)                  | The variables in the root README, with `DATA_PATH=/volume1/docker/calorie/data`    |
| `data/` (700)                 | `sqlite.db`                                                                        |
| `deploy/` (700)               | The script's backups, logs, lock and journal (`CALORIE_STATE`)                     |

The override names the project `calorie`, which is how the script finds the containers. It also
joins both services to the NAS's `proxy` network, where the tunnel reaches them:

- `calorie.dagdappshub.com` → `calorie-web:3000`
- `calorie-api.dagdappshub.com` → `calorie-api:3001`

Keep the loopback ports 3010 and 3011 published: the script health-checks through them.

On `/volume1`, new files and folders are readable and writable by every user (through ACLs). `sed -i`
counts as a new file, because it writes one. Run `chmod` again after every edit of `.env` and after
unpacking `data/`.

## SSH on UGOS

UGOS undermines a locked-down deploy key in two ways:

- **It drops SSH from the tailnet.** A `UG_SSH_INPUT` chain, evaluated before the firewall profile
  and hidden from the Control Panel, accepts port 22 only from `192.168.0.0/16`, `10.0.0.0/8` and
  `172.16.0.0/12`. To get around it, the NAS's `tailscale` container forwards port 22 of the
  tailnet IP to the LAN IP with Tailscale Serve. sshd then sees every deploy arrive from the NAS's
  own LAN IP.
- **It ignores `command=` in `authorized_keys`.** `/etc/ssh/sshd_config` ends with
  `ForceCommand /etc/ssh/force_command.sh`, which runs any command for admin users.
  [`svc-master/sshd-calorie-deploy.conf`](svc-master/sshd-calorie-deploy.conf) sets a
  `ForceCommand` for the deploy user that wins over UGOS's: the
  [`svc-master/calorie-deploy-gate`](svc-master/calorie-deploy-gate) script. When the login used
  the deploy key (identified through `ExposeAuthInfo`), the gate runs `calorie-deploy`; every other
  login goes on to UGOS's script.

The deploy key's line in `~/.ssh/authorized_keys`:

```
restrict,from="<NAS_LAN_IP>",command="CALORIE_STACK=/volume1/docker/calorie CALORIE_STATE=/volume1/docker/calorie/deploy /home/<DEPLOY_USER>/bin/calorie-deploy" ssh-ed25519 <KEY> github-deploy-open-calorie-tracker
```

`command=` only takes effect if UGOS ever drops its `ForceCommand`. Keep it, so the key stays locked
down in that case.

## Set up a server

Run these from a checkout of this repo, with an SSH alias `svc-master` for the deploy user.

1. **Folders:**
   `ssh svc-master 'mkdir -p /volume1/docker/calorie/data /volume1/docker/calorie/deploy ~/bin && chmod 700 /volume1/docker/calorie/data /volume1/docker/calorie/deploy'`
2. **Compose files and script,** taken from `main`:

   ```bash
   git show origin/main:docker-compose.yml | ssh svc-master 'cat > /volume1/docker/calorie/docker-compose.yml'
   ssh svc-master 'cat > /volume1/docker/calorie/docker-compose.override.yml' < deploy/svc-master/docker-compose.override.yml
   git show origin/main:deploy/calorie-deploy | ssh svc-master 'cat > ~/bin/calorie-deploy && chmod 755 ~/bin/calorie-deploy'
   ```

3. **`.env`:** write it, then run `chmod 600`. The step is done when
   `docker compose config -q` passes in the app folder.
4. **First start.** The script only replaces containers that already exist, so start the stack
   once by hand:
   - pull `ghcr.io/diegoagd10/open-calorie-tracker-{api,web}:<sha>`
   - tag the images `calorie-api:latest` and `calorie-web:latest`
   - run `docker compose up -d --no-build --pull never --wait`
5. **SSH** needs sudo. Keep a second session open in case you lock yourself out.
   1. Forward port 22: `docker exec tailscale tailscale serve --bg --tcp 22 tcp://<NAS_LAN_IP>:22`
   2. Add the deploy key line above to `~/.ssh/authorized_keys`.
   3. Copy `deploy/svc-master/` to the NAS as `~/calorie-sshd`, then run this there:

      ```bash
      key=$(grep ' github-deploy-open-calorie-tracker$' ~/.ssh/authorized_keys | grep -o 'ssh-ed25519 [A-Za-z0-9+/=]*')
      sed "s|<DEPLOY_PUBLIC_KEY>|$key|" ~/calorie-sshd/calorie-deploy-gate | sudo tee /etc/ssh/calorie-deploy-gate.sh > /dev/null
      sed "s|<DEPLOY_USER>|$USER|" ~/calorie-sshd/sshd-calorie-deploy.conf | sudo tee /etc/ssh/sshd_config.d/A1-calorie-deploy.conf > /dev/null
      sudo chown root:root /etc/ssh/calorie-deploy-gate.sh /etc/ssh/sshd_config.d/A1-calorie-deploy.conf
      sudo chmod 755 /etc/ssh/calorie-deploy-gate.sh && sudo chmod 644 /etc/ssh/sshd_config.d/A1-calorie-deploy.conf
      sudo sshd -t && sudo systemctl reload ssh
      ```

   The name `A1` sorts before UGOS's own drop-ins and the main file, so its `ForceCommand` wins. The
   step is done when `sudo sshd -T -C user=$USER,host=h,addr=100.64.1.1 | grep forcecommand` prints
   the gate, and a new SSH login still works.

6. **GitHub and Tailscale:** set the secrets listed above, and grant `tag:ci` `tcp:22` to the
   NAS's tailnet IP.

The server is ready when the Deploy workflow, run with `check`, ends with `RESULT ok`.

## Move to another server

1. Set `DEPLOY_ON_MERGE` to `false`.
2. Prepare the new server with steps 1–3 and 5 of "Set up a server".
3. Stop the old stack with `docker compose stop`. A clean stop writes SQLite's pending changes
   into `sqlite.db`. Downtime starts here.
4. Copy `data/` through your laptop, because UGOS refuses `scp` to `/volume1`:
   `ssh old 'tar -C <parent> -cf - data' | ssh svc-master 'tar -C /volume1/docker/calorie -xf -'`.
   Then run `chmod 700` on the folder and `chmod 600` on its files.
5. Do step 4 of "Set up a server" with the old server's version, the last line of its
   `deploy/deployed` file.
6. Move both hostnames to the new server's tunnel, removing them from the old tunnel first. A 521
   for a few seconds after saving is Cloudflare updating DNS. Downtime ends here.
7. Update `DEPLOY_HOST` and `DEPLOY_KNOWN_HOSTS`.
8. Run the Deploy workflow with `check`, then with `deploy`.
9. Set `DEPLOY_ON_MERGE` back to `true`.

## Check by hand

On the NAS:

```bash
SSH_ORIGINAL_COMMAND=check CALORIE_STACK=/volume1/docker/calorie CALORIE_STATE=/volume1/docker/calorie/deploy ~/bin/calorie-deploy
```

UGOS sets `SSH_ORIGINAL_COMMAND` to the whole command of every SSH session. The script reads that
variable before its arguments, so pass the request there. An argument alone gets `RESULT rejected`.

## Freeze a reference before changing the deployer

Before another tool takes over deployment, record what runs now and repeat the record on the day of
the change. [`calorie-baseline`](calorie-baseline) only reads: it changes no container, file or
database, and prints no secret value. Install it next to the deploy script. The deploy key cannot
run it, because the gate only starts `calorie-deploy`.

```bash
ssh svc-master 'cat > ~/bin/calorie-baseline && chmod 755 ~/bin/calorie-baseline' < deploy/calorie-baseline
ssh svc-master 'umask 077; CALORIE_STATE=/volume1/docker/calorie/deploy ~/bin/calorie-baseline > ~/calorie-reference'
ssh svc-master 'CALORIE_STATE=/volume1/docker/calorie/deploy ~/bin/calorie-baseline ~/calorie-reference'
```

The first command freezes the reference and the second repeats every check against it. Keep a copy
of `~/calorie-reference` with the private migration evidence. The record holds the revision, image ID and
registry digest of both images, the environment variable names of each container, the data folder
with its owner and mode, the schema and migration fingerprint (the same one `calorie-deploy`
journals), the number of migrations, the MCP mode and origin, the Compose file hashes, the
installed deploy script's hash and the last deployed revision.

It fails, naming each broken contract, unless:

- exactly one `api` and one `web` container run, with the same 40-character revision and a
  registry digest each,
- the web container has none of the API's secrets and reaches the API at `http://api:3001`,
- only the API mounts the data folder, which has mode 700, and `DATABASE_URL` is
  `file:/app/data/sqlite.db`,
- `PRAGMA integrity_check` returns `ok` and `PRAGMA foreign_key_check` returns no rows,
- `/v1/health` and `/login` answer 200, and an anonymous `POST /mcp` gets 401 with the
  challenge for `OCT_PUBLIC_API_ORIGIN` (or 404 with OAuth `off`),
- `.env` has mode 600, no deploy holds the lock, no journal or maintenance hold exists, and the
  last line of `deployed` is the running revision.

| Exit | Result                                                                 |
| ---- | ---------------------------------------------------------------------- |
| 0    | `RESULT ok`: every check passed and nothing differs from the reference |
| 1    | `RESULT failed`: each `FAIL` line names a broken contract              |
| 2    | `RESULT rejected`: the reference file does not exist                   |
| 5    | `RESULT changed`: each `CHANGED` line is a field that differs          |

The record does not replace these private copies, taken by the operator on the NAS: both images
saved by ID (`docker save`), the output of `docker compose config` (it contains secrets, so
encrypt it), the MCP gate's configuration and the deploy state folder. On GitHub, note
`gh variable get DEPLOY_ON_MERGE`, the Deploy runs that are queued or in progress and the names
in `gh secret list --env production`.

`deploy/test-calorie-baseline` runs every check against a synthetic database, with local
functions in place of Docker and HTTP. CI runs it with the `calorie-deploy` drill.

## Rehearse recovery before changing the schema

A merge updates images. The server keeps its own copy of `~/bin/calorie-deploy`, Compose files
and environment. Hold automatic deployment or defer merges that change the schema. On each
authorized target, install the reviewed script atomically while no deploy is running. Compare
`sha256sum ~/bin/calorie-deploy` with the reviewed file. Run the following from a checkout.

```bash
deploy/test-calorie-deploy ~/bin/calorie-deploy
```

This drill uses disposable SQLite databases and substitutes local functions for Docker and
health checks. Record the host, revision, digest and results. Also rehearse the actual images on
an isolated copy with the intended Compose configuration. Check both health endpoints and a
newer write after recovery. Repeat the interrupted recovery case after restart. Keep the tunnel
closed through the drill. Only resume deployment after each target passes.

## Recover an unhealthy release

Exit 20 means the previous images passed health checks against the current database. This
requires the same schema and migration history, an intact database and no broken references.
The script never copies an old backup over newer writes.

Exit 30 means automatic recovery stopped. A failed rollback, changed schema, interrupted
restore or unreadable journal requires maintenance. The script stops both services and records
a hold in `$CALORIE_STATE/maintenance`, outside SQLite. A retry checks this directory even
if the journal is missing. A check reports an interruption with exit 4.

1. Close both tunnel routes. Verify the containers are stopped and no other writer can run.
   Preserve the current database, WAL, journal, backups and logs. If Docker or the state
   volume failed, keep the routes blocked until both are available.
2. On a copy, inspect the migration journal, schema and any cutover marker. Run
   `PRAGMA integrity_check` and `PRAGMA foreign_key_check`. Resolve discrepancies before
   starting anything. Use a compatible image and its original secrets on the latest data.
   After an account conversion this must be a version that reads the converted accounts.
3. With traffic still closed, verify health, current sign-in, diary continuity and revocations.
   Archive the incident journal and any partial restore, then remove the empty maintenance
   directory under the deployment lock. Run the manual check before reopening the routes.

Restoring data after physical loss needs separate approval. Reconcile later writes and
revocations in isolation. Block uncertain credentials, preserve the original cutover time and
invalidate old sessions and tokens before reopening. Keep the API key encryption secret for
valid keys. Confirm revoked access still fails.

## Rehearse the web account conversion

Leave the bridge serving the original database while rehearsing on disposable copies. Provision an independent random secret of at least 32 bytes
as `OCT_WEB_SECRET` in the API environment. Generate it once, keep it in the deployment secret
store, and reuse the same value for the bridge and its recovery image. Keep JWT configuration
and the API key encryption secret unchanged. Check presence in the API and absence in Next
without printing values. Both the rehearsal and the upgraded API require this secret.

Rehearse `apps/api/drizzle/0011_convert_web.sql` exclusively on disposable databases.
Exercise it with the pinned migrator and an isolated copy of the production API image.

```bash
pnpm --filter api exec vp test run test/web-cutover.e2e-spec.ts
```

Use synthetic owners, including an inactive owner, a recent password change and a populated
diary. Stop all writers before copying SQLite with its backup API. Confirm free space, the
migration journal, database integrity and foreign keys. Record only revisions, counts and
elapsed time. Verify the restored copy independently. Measure the full offline interval and
compare it to the approved maintenance window before scheduling a cutover.

The rehearsal requires the expanded schema, empty destination tables, normalized unique
names, positive safe owner IDs and compatible password hashes. A single invalid row blocks
the entire conversion. Compare each new account with its original credential in the same
transaction. Inject interruptions around the copy, column removal and migration marker.
A failed transaction must leave the previous schema, credentials and journal intact.
A committed conversion requires the bridge image on the current database. Verify sign-in,
password changes, the diary and API keys before opening traffic.

Rehearsal grants no authorization to convert a live installation. Keep rollout on hold until
the bridge image, Compose configuration, secrets and recovery procedure have been verified on
each target and the operator has approved a time window and an owner for the cutover.

## Convert web credentials in maintenance

Keep automatic deployment off until the operator has installed the bridge, tested recovery
and approved a maintenance window. Normal API startup, seed and reset refuse an existing
manual database. A blank install needs `OCT_WEB_SECRET` from the start. Preserve that secret,
JWT settings and API key encryption secret across every image.

1. Complete the recovery and conversion drills above. Retain the exact P14 API image locally.
   Record the digest of the running image, the operator, the window and the recovery path.
   Confirm the reviewed deploy script and Compose files are installed. Verify secret presence
   in the API and absence from Next without printing values. Keep the maintenance hold outside
   SQLite until every verification below passes.
2. Drain traffic and stop the API, jobs, CLI and every writer. Hold the deployment lock. Validate
   UTC time, disk space, database integrity, foreign keys and migration history. Take a consistent
   SQLite backup and verify its restored copy in isolation. Close the database cleanly with no
   pending WAL or rollback journal. Do not replace or modify the database after preparation.
3. Have the deployment process stage two independent records in a fresh `pending` directory
   inside its protected cutover state. Mount only that state directory and the intended data
   into a single offline candidate API container. Run as their owner. Keep both directories
   private (0700) and files owner-only (0600). Use Unix seconds and lowercase SHA-256 hex.
   - `prepared.json` records a fresh UUID in `id`, the retained P14 `sha256:…` image ID in
     `image`, the UTC second of preparation in `preparedAt` and the `database` fingerprint.
     Join the file's decimal device number, decimal inode and SHA-256 of its exact bytes with
     `:`, as seen from the container. Confirm the P14 image was running on this installation.
   - Only after separate operational approval, `approval.json` records the SHA-256 of the exact
     bytes of `prepared.json` in `preparation`, issue time in `issuedAt` and the end of the
     approved window in `expiresAt`. Never put either record in a PR or the database.
4. Pass the complete API configuration, the absolute `file:` database URL, the dedicated state
   directory as `OCT_CUTOVER_STATE` and the independently verified P14 image ID as
   `OCT_P14_IMAGE`. Use `node dist/cutover.js` in that container once. This is the only command
   that converts a manual database. It consumes the pending records before migration. Preserve
   all spent and rejected directories, including both records. A rejected, interrupted or expired run requires
   inspection and fresh preparation and approval before any retry.
5. Keep traffic closed. Check the migration journal, the single cutoff marker, integrity, foreign
   keys, account and owner counts, and the absence of the old hash column. Compare diary and API
   key ownership totals. Confirm service health, setup and anonymous session state. Record only
   revision, timing and totals. Verify a real owner login and diary read privately before retiring
   the manual provider.

If the transaction aborted, the bridge can still serve the manual schema. After commit, start
the retained P14 image or a newer compatible image against the **current** database with the same
secrets. Confirm the latest password and any new account still work. Never restore pre-cutover
passwords. If the outcome is unclear, preserve the hold and reconcile the marker, journal and
schema before reopening traffic.

## Retire legacy web sessions

For every installation serving users, record the last possible issuance of a web JWT in UTC.
Verify the clock and confirm that the previous issuer stayed disabled for 30 full days after
that time. Keep the compatible release in place if the timestamp or clock is uncertain. A
quiet access log cannot establish expiry.

Keep the original cutoff in `oct_cutover` during recovery and rollback. Never advance it.
Test the retained compatible image against the current database and verify that an expired
web JWT still fails. Check an existing Better Auth session, a new login, the diary and a
scoped API token before reopening traffic.

For a first upgrade from manual credentials after retirement, tell users they must sign in again.
Rehearse the upgrade on a copy, install the verified P14 bridge and follow the
[offline conversion procedure](#convert-web-credentials-in-maintenance) before starting the
current release. Keep the bridge image and its digest available for recovery.

## Rehearse OAuth over HTTPS

Keep production in `OCT_MCP_OAUTH=off`. Only use a separately approved rehearsal stack. Create one disposable database through the bridge and conversion procedure above, and another through first registration. Use synthetic owners. Keep the original server, its credentials and its tunnel routes out of the rehearsal.

1. Hold deployment. Install the reviewed Compose file alongside the target’s override and private environment file on the rehearsal host. A new image alone leaves those files unchanged. Keep `.env` at 0600 and the data and deployment directories at 0700. Check ACLs. Set `OCT_MCP_OAUTH=off`, run `docker compose config -q`, and recreate both containers. Check that only the API receives the web, JWT, API key and OAuth settings. Compare environment names and presence in memory. Never print the full environment, rendered configuration, container inspection or secret file.
2. Use one API process per database. Keep the host ports on loopback or remove them on an isolated test network. Terminate TLS with a verified certificate on port 443. Set `OCT_PUBLIC_API_ORIGIN` to that exact HTTPS origin without a path, query, fragment, trailing slash or explicit default port. A hostname change requires a newly provisioned reader and new client approvals.
3. Put the consent and MCP listener on its own host. Require that exact Host, preserve Origin, the challenge and the consent cookie, disable caching and deny all other paths and methods. Never expose `/v1`, Next, introspection or registration through this listener. Accept only these requests.

   | Method       | Path                                                                                                                                     |
   | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
   | GET          | `/.well-known/oauth-protected-resource`, `/.well-known/oauth-protected-resource/mcp`, `/.well-known/oauth-authorization-server/api/auth` |
   | GET          | `/api/auth/oauth2/authorize`                                                                                                             |
   | POST         | `/api/auth/oauth2/token`, `/api/auth/oauth2/revoke`, `/mcp`                                                                              |
   | GET and POST | `/connect` without a query. POST requires the exact origin and the app verifies the intent cookie and CSRF token.                        |

4. Strip incoming forwarding headers. Set the verified caller address at the last trusted hop. For a tunnel, accept a single `CF-Connecting-IP` only from the authenticated tunnel peer on a private network. Set API `TRUST_PROXY` to the actual trusted sources. Verify that Next and the consent form see the same client IP and ignore a spoofed header. Test the per-minute limits separately for OAuth and MCP, 120 per IP and 600 per client. Limit OAuth forms and queries to 16 KiB and MCP bodies to 64 KiB.
5. Use local metadata and signing keys for disconnected tests. An authorized hosted rehearsal also needs outbound HTTPS for the exact client documents and ChatGPT key set in [the client profiles](../apps/api/src/auth/oauth/clients.ts). Test again after a cold restart. The SDK can revalidate metadata while checking an active grant. If that lookup fails, access can be denied even when discovery and health pass.

### Private OAuth reader

Generate separate random `OCT_ISSUER_SECRET` and `OCT_TOKEN_HASH_KEY` values with `openssl rand -hex 32` for each. Keep them independent of `JWT_SECRET`, `OCT_WEB_SECRET`, `API_KEY_SECRET` and the reader. Supply the origin and those keys to the API only. Keep them stable across normal restarts.

Under the deployment lock, stop writers. Mount a dedicated private directory outside the database and checkout into one short-lived API container. The directory must belong to the container user, have mode 0700 and contain no symlinks. Set `READER_DIR` to its absolute path. With the reviewed image and environment in place, run the following once.

```bash
docker compose run --rm --no-deps -T \
  -e OCT_MCP_OAUTH=off -e OCT_READER_FILE=/reader/active.json \
  -v "${READER_DIR:?Set the protected reader directory}:/reader" \
  api node dist/provision-reader.js
```

Repeat the same command to verify the existing credential or resume an interrupted provisioning with its `.pending` directory. Keep the resulting JSON file at 0600. Import `readerId` and `readerSecret` directly into the secret store as `OCT_READER_ID` and `OCT_READER_SECRET`. Only the one-off container uses `OCT_READER_FILE`.

Set `OCT_MCP_OAUTH=read`, run `docker compose config -q` and recreate the services. A missing, disabled or mismatched reader must prevent startup. Check both health endpoints, native sign-in and the [Claude](../docs/connect-claude.md) and [ChatGPT](../docs/connect-chatgpt.md) rehearsals on each database. From outside the application network require 401 and the canonical resource challenge on an anonymous `POST /mcp` over HTTPS. Confirm a real authorized read. Use `append` only for the approved food-logging test and require fresh consent for writing.

For rotation, use a new file in the protected directory. Verify it, switch both API secret references, recreate the API and repeat an authorized read before retiring the previous client. If verification fails, return to the previous reader with ingress closed. Once the replacement works, stop writers and retire the old reader in a transaction with foreign keys enabled. Bind both IDs privately. Require exactly one deleted row and recheck active and rejected introspection after restart.

```sql
DELETE FROM issuer_oauth_client
WHERE clientId = :previous AND clientId <> :replacement
  AND name = 'OCT internal reader';
```

### Pause, reduce or close access

- **Pause.** Close the external listener, set the mode to `off` and recreate the API. Verify that discovery and delegated endpoints return 404 on the private API. Owners can still disconnect in Settings or use their web session on `DELETE /v1/settings/connections/<grantId>`. Unexpired grants can work again after a pause.
- **Reduce.** Change `append` to `read` with ingress closed. Before serving, the API discards pending write approvals and closes write grants. Check that existing read-only clients work and earlier write credentials fail even after changing back to `append`.
- **Emergency shutdown or permanent removal.** Close ingress immediately. Stop the API, workers and CLI writers under the deployment lock and set the mode to `off`. Preserve the current database and WAL. With approval for revocation, verify the target and schema, then run this transaction once against the stopped database using a client that halts on error. It revokes **every owner’s** grants and keeps the revision history. Do not reopen on any error.

```sql
PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;
DELETE FROM oauth_intents;
DELETE FROM oauth_pending;
UPDATE oauth_client_versions SET version = version + 1;
UPDATE oauth_connections SET sub = NULL, revision = revision + 1,
  revoked_at = CAST(ROUND(unixepoch('subsec') * 1000) AS INTEGER)
WHERE revoked_at IS NULL;
UPDATE oauth_subjects SET sub = NULL, authorization_code_id = NULL;
DELETE FROM issuer_verification;
DELETE FROM issuer_user;
COMMIT;
```

Require zero live bindings, pending approvals, intents, technical users, issuer sessions, verification codes, consents, access tokens and refresh tokens. Check integrity and foreign keys. Restart in `off` mode. Verify owner access and an empty connection list. In rehearsal only, briefly enable read access and confirm the old tokens fail, then return to `off`.

### Recover after physical data loss

An image failure follows [the normal recovery procedure](#recover-an-unhealthy-release) on the **latest** database. Restoration requires separate approval for data loss.

1. Close ingress. Record a maintenance hold outside SQLite and preserve the latest data, WAL and deployment journal. Work on an isolated restore with no other writers. Validate integrity, foreign keys and the migration journal. Convert older copies offline if needed. Keep the original cutover instant. If that instant cannot be verified, keep access closed.
2. Reconcile every later write and revocation, including passwords, diary changes and API keys. Check owner and native account pairing by ID. Block access for uncertain credentials pending authorized recovery. Keep an account or installation closed if the current password cannot be established. Preserve `API_KEY_SECRET` for verified keys and withhold any key of uncertain status until reissued.
3. Apply the emergency revocation transaction to the recovered copy. Purge `ba_session` and `ba_verification` and retire all restored internal readers. Rotate the external token HMAC, issuer, web session and JWT secrets together while offline. Provision a new reader. Keep issuer, audience and the original cutover time intact.
4. Require old sessions, JWTs, removed keys, access and refresh tokens to fail. Verify the current password, a retained API key, the diary, both MCP paths and the absence of restored grants. Repeat on isolated synthetic copies for a converted owner and a newly registered owner. Check both a retained key and a revoked key after restoring. Only release the maintenance hold after all checks pass and the authorized operator accepts reconciliation.

### Monitor without storing requests

Count outcomes by surface, provider, known client and coarse error category. Alert on unexpected 5xx, shifts in 401, 403, 423 or 429 responses, revision mismatches, excess permissions or acceptance of a retired session. Close the affected route and repeat the recovery checks on a security or data failure. Disable request logging, tracing and dumps at the proxy, tunnel and backend. Exclude headers, cookies, credentials, callback URLs, query strings, request bodies, verifiers, diary data and personal identifiers from logs, metrics and evidence.
