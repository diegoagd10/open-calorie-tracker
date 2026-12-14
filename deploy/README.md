# Deploying Open Calorie Tracker

Production runs on **svc-master**, a UGREEN NAS running UGOS Pro, behind the NAS's Cloudflare
tunnel. Every merge to `main` deploys itself once CI passes. Images are built on GitHub, never on
the server.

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

## Private OAuth reader

Connector access defaults to `OCT_MCP_OAUTH=off`. The API ignores unused OAuth variables in
this mode. This revision has no public OAuth routes. Keep production disabled.

For an isolated rehearsal, supply the existing API settings and four values to the API process
alone. Choose the exact HTTPS origin without a path or trailing slash in `OCT_PUBLIC_API_ORIGIN`.
Generate separate random values for `OCT_ISSUER_SECRET` and `OCT_TOKEN_HASH_KEY` using
`openssl rand -hex 32` for each. Keep both stable and independent of the JWT, web and API key
secrets. Set `OCT_READER_FILE` to an absolute path in a dedicated owner-only directory (0700)
outside the repository and outside SQLite. Keep credentials and intermediate files private.

Run `node dist/provision-reader.js` in the built API image under the deployment lock. Run only
one provisioning command at a time. It registers one confidential client bound to the origin's
`/mcp` resource. An interrupted run can resume using the same path and its `.pending` directory.
Repeating the command checks the existing credential and fails on missing, disabled or altered
client state. Never print the file, include it in verification output or send it to Next.

Use the deployment secret store to import `readerId` and `readerSecret` from this 0600 JSON file
as `OCT_READER_ID` and `OCT_READER_SECRET`. A test API with `OCT_MCP_OAUTH=read` or `append` now
verifies the reader at startup through the private SDK. No reader credentials belong in a request
to the application. For rotation, provision a replacement at a new protected path, validate it,
switch the API secret references, then retire the previous reader.
