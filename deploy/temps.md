# Move production to Temps

Keep the legacy deployer active until the rehearsal passes. Merging this change leaves
the current deployment settings in place. A merge can still trigger the legacy deployer.

| Repository variable `DEPLOY_TARGET` | What Deploy does                                                                                                                                                     |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unset or `legacy`                   | Allow manual actions. Deploy automatically only with `DEPLOY_ON_MERGE=true`.                                                                                         |
| `paused`                            | Skip automatic deployments and reject manual actions.                                                                                                                |
| `temps`                             | Require `DEPLOY_ON_MERGE=false`. Only a successful push CI run on the current tip of this repository's `main` can advance `temps-production`. Reject manual actions. |
| Any other value                     | Fail the plan.                                                                                                                                                       |

CI still tests both Docker targets. In Temps mode, Deploy only advances a Git ref.
Temps builds both production images from the same source revision. A successful
branch update says nothing about application health.

## Rehearse with synthetic data

1. Run `deploy/test-production-gate` and `node --test scripts/test-temps-start.ts` with
   Node 26. Use a separate repository and Docker daemon for the live rehearsal.
   Give each rehearsal its own Compose project. Keep all Temps storage checks enabled.
   Compose scopes both named volumes to the project. A new project or environment
   can select empty volumes. Keep the original project and environment across releases.
2. Pre-create `temps-production` at an approved commit on `main` that contains this Compose file.
   Protect it against deletion, force pushes and writes outside the release workflow.
   Verify that the job's `GITHUB_TOKEN` can fast-forward it and that the Temps GitHub App
   receives the push. Leave activation paused if either check fails.
3. Before connecting the repository, isolate ingress and storage. Project creation can queue
   a build. Select `compose.temps.yml` explicitly. Subscribe only to `temps-production`.
   Disable previews and automatic rollback. Allow one API replica. Stop the old one before
   starting its replacement. The API also holds an exclusive lock on the shared data volume.
4. Mount the files below only in `api`. Leave project variables and build arguments empty.
   Temps beta.68 can pass project settings to both builds and both services.
5. Import a synthetic database as described below. Test a failed CI run, a superseded
   commit and a passing commit. Only the last may deploy. Match the deployed SHA to CI.
   The NAS prototype needed an explicit SHA because the host lacked `git`. Confirm the
   webhook delivers the SHA and Temps can fetch it before switching production.
6. Check the effective mounts, API startup command `node temps-start.ts` and dynamic
   ports on `127.0.0.1`. Verify that a restart and replacement preserve the data.
   Confirm both services recover after a host restart and the web container has no API secrets.
   Complete the rollback drill before scheduling the maintenance window.

## Configure API files

Use one file per setting at `/run/secrets/<NAME>`, readable by UID 1000. Keep credentials
outside the checkout. Copy the effective legacy values, including defaults. The API
removes one trailing line ending. Keep the original issuer, audience and keys.

- Always set `JWT_SECRET`, `JWT_ISSUER`, `JWT_AUDIENCE`, `API_KEY_SECRET`, `OCT_WEB_SECRET`,
  `OCT_MCP_OAUTH`, `TRUST_PROXY` and `OPEN_FOOD_FACTS_USER_AGENT`. Check the trusted proxy
  setting against the new last hop.
- With OAuth enabled, also set `OCT_PUBLIC_API_ORIGIN`, `OCT_ISSUER_SECRET`, `OCT_TOKEN_HASH_KEY`,
  `OCT_READER_ID` and `OCT_READER_SECRET`. Keep the existing reader and access mode.

## Activate during maintenance

1. Freeze merges. Set `DEPLOY_TARGET=paused` and `DEPLOY_ON_MERGE=false`. Drain existing Deploy
   jobs and check the NAS deploy lock. [Record the baseline](README.md#freeze-a-reference-before-changing-the-deployer).
   Retain the last compatible images. Disable the legacy deploy key and pause the Temps trigger.
2. Close web, API and MCP ingress. Stop legacy containers and every database writer.
   Prevent automatic restarts. With the WAL still present, use SQLite's `.backup` on the stopped
   database. Require `PRAGMA integrity_check` to return `ok` and `PRAGMA foreign_key_check` to
   return zero rows. Compare migration history and user and diary counts with the source.
   Keep a protected copy off the NAS.
3. Read the effective Compose project name from Temps. Run
   `docker compose -p <project> -f compose.temps.yml config --volumes` to check the
   logical names. Inspect the Docker volumes and match their Compose project and
   volume labels before importing data. If the names or labels differ, stop. Install the verified copy as
   `sqlite.db` in the empty `<project>_data` volume mounted at `/app/data`.
   Mount `<project>_backups` at `/app/backups`. Use UID and GID 1000, mode 0700
   for both directories and 0600 for the database. Keep both volumes private and persistent.
   The API verifies a snapshot before starting migrations. It keeps ten managed snapshots
   and replaces an identical latest copy on retry. These local copies do not replace off-site backups.
4. Start the approved release branch revision and verify `/v1/health`, `/login`, an existing
   session, fresh sign-in, recent diary entries and API keys. Check the three upstreams below.
   Use stable private service routing or refresh loopback ports after each replacement.
5. Reopen ingress only after all checks pass. Enable the verified branch trigger.
   Set `DEPLOY_TARGET=temps` and leave `DEPLOY_ON_MERGE=false`. Resume merges.
   Monitor the first automatic build and both service health checks.

| Host                          | Private destination                         | Check                                                                                                                 |
| ----------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `calorie.dagdappshub.com`     | web port 3000                               | The web uses `http://api:3001`.                                                                                       |
| `calorie-api.dagdappshub.com` | API port 3001                               | Preserve the existing restriction to `/v1` and its descendants.                                                       |
| `calorie-mcp.dagdappshub.com` | Existing Nginx gate on 8080 → API port 3001 | Preserve the gate's filters. With OAuth enabled, verify discovery, the original 401 challenge and an authorized read. |

## Drill a failed release

1. On the isolated project, record the migration history. Write a diary entry after the
   first snapshot. Deploy a revision that fails at startup. Check both endpoints directly.
   The prototype showed an active release while both endpoints were down. Its rollback returned HTTP 500.
2. Pause both deployment triggers. Close ingress and stop writers. Preserve the current
   database, WAL, logs and snapshots. Verify integrity and migration compatibility on a copy.
3. Manually redeploy the last compatible API and web pair with the current volumes and secrets.
   Check the newer entry and existing session after restart. Open the earlier snapshot separately
   and confirm it contains the older data. Never copy it over newer writes.
4. Repeat with a migration the older image lacks. Confirm that image refuses to start.
   Keep ingress closed and test a compatible fix on a copy before deploying it.
   Returning to the legacy stack also requires a fresh, verified copy of the current database
   and compatible images. For physical loss, use the [recovery procedure](README.md#recover-after-physical-data-loss).
