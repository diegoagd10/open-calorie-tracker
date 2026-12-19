<img src="assets/icon.svg" width="64" height="64" alt="">

# open-calorie-tracker

Created in [T3 Code](https://t3.codes).

## Stack

- `apps/web` — Next.js (App Router, TypeScript, Tailwind)
- `apps/api` — NestJS + Drizzle ORM (SQLite)
- `packages/shared` — login schema (zod) and auth constants used by the web app, the API and the tests

## Development

Node 26 and pnpm 12.15.0 are pinned in `mise.toml`, which `mise install` reads. The web tests, the
formal verifications and `control-oct.ts` spawn `pnpm`, so it has to be on `PATH`. Without mise,
install it the way the `Dockerfile` does: `npm install -g corepack@0.36.0 && corepack enable`.

```bash
pnpm install
pnpm --filter web exec playwright install chromium   # browser tests
cp apps/api/.env.example apps/api/.env
# Set OCT_WEB_SECRET in apps/api/.env to a fresh value from openssl rand -hex 32
cp apps/web/.env.example apps/web/.env.local
pnpm --filter api db:seed     # creates the development user (SEED_USER_* in apps/api/.env)
pnpm dev:api                  # http://localhost:3001
pnpm dev:web                  # http://localhost:3000
pnpm --filter @open-calorie-tracker/shared dev   # only when editing packages/shared
```

## Code quality ([Vite+](https://viteplus.dev))

```bash
pnpm check      # TypeScript-only rule + format + lint + type check
pnpm check:fix  # same, auto-fixing format and lint issues
pnpm lint       # vp lint (Oxlint)
pnpm fmt        # vp fmt (Oxfmt)
pnpm test       # vp test (Vitest)
pnpm test:cov   # tests with coverage; fails below 95% of statements
```

`packages/shared` is built with `vp pack` on `pnpm install`, on `pnpm build` and before the tests;
while editing it, keep its `dev` script running in watch mode.

The web tests run `next build`, and Next.js locks its build directory while `next dev` runs, so
stop `pnpm dev:web` before running them. They start two environments, one with the seed user and
one without users, on ports 3100–3102 and 3200–3202. To run them next to another checkout's tests,
pick other ports with `WEB_TEST_BASE_PORT` (the second environment uses the base port + 100):

```bash
WEB_TEST_BASE_PORT=4100 pnpm --filter web exec vp test run
```

Lint and format settings live in the root `vite.config.ts`; test settings live in each package's
`vite.config.ts`.

### Web requests

`pnpm check` runs `scripts/check-web-requests.ts`, which fails on new browser code that sends its
own HTTP requests. Daily Goals is the reference example:

- Reads use TanStack Query with `requestJson` against a GET Route Handler:
  `useQuery({ queryKey: ['daily-goals'], queryFn: () => requestJson('/api/daily-goals') })` in
  `apps/web/src/components/settings/use-daily-goals.ts`, served by
  `apps/web/src/app/api/daily-goals/route.ts`. `useLogInWhenExpired(query.error)` from
  `apps/web/src/components/use-log-in-when-expired.ts` sends the user to `/login` on a 401.
- User-initiated writes call an async Server Action through `useMutation`.
  `apps/web/src/app/settings/actions.ts` passes the input parsed with the shared schema and the
  NestJS client to `saveAction` from `apps/web/src/lib/save-action.ts`. It reads the session cookie
  and returns a `SaveResult<T, R>`: `saved` with the value, `invalid`, `unauthorized`, `failed`, or
  a refusal the action names for a status, such as `taken` for 409 when an API key name exists. A
  204 saves with no value. It never throws or redirects. The hook updates the query cache on success
  and keeps a ref so a double submit sends one action. A dialog can also call the action straight
  from its submit handler, as the API key and password dialogs do.
- The weight goal (`use-weight-goal.ts`), Profile (`use-profile.ts`), API keys
  (`apps/web/src/components/settings/api-keys/`), Change password and Weight History
  (`apps/web/src/components/weight/use-weight-history.ts` with `apps/web/src/app/weight/actions.ts`)
  follow the same pattern. Weight History keeps a saved weigh-in on screen until the history
  refetch succeeds.
- The Food Log reads the day (`apps/web/src/components/food-log/use-daily-log.ts`) and the week
  strip (`use-daily-summaries.ts`) the same way. Their query keys carry a visit number, so opening
  a day or a week again loads it afresh and ignores an answer that an earlier visit still waits
  for.
- Food and water entries are written by the Server Actions in `apps/web/src/app/entries.ts`. The
  create actions require the dialog's `requestId`, so a retry after a lost answer saves the entry
  once. `apps/web/src/components/entry-outcome.ts` turns their results into the dialogs'
  outcomes. The Add food dialog reads serving sizes with `useQuery` from `GET /api/serving-sizes`.
- Log in (`apps/web/src/app/login/actions.ts`), create account (`app/register/actions.ts`) and log
  out (`app/log-out.ts`) are Server Actions that set or clear the session cookie and return a typed
  result. Disconnecting a connected app is `disconnectApp` in `app/settings/actions.ts`, and the
  Connected apps list loads with `useQuery` from `GET /api/connections/tools`.
- One raw request stays on purpose: a Connected apps access change is a `keepalive` `PATCH
  /api/connections/:id`, so it still reaches the server when the owner leaves Settings or closes
  the tab right after a switch. Server Actions cannot use `keepalive`. `sendRequest` in
  `apps/web/src/components/requests.ts` sends only this `PATCH`, and nothing else may call it. The
  checker's baseline keeps its 2 findings, and #137 lists them. The checker identifies them by
  that file and function name, so moving or renaming the helper counts as 2 new findings.
- `apps/web/src/proxy.ts` lets requests with a `Next-Action` header through, because redirecting
  them to `/login` would replay the action POST there. The action checks the session itself.
- `apps/web/test/settings.e2e-spec.ts`, `apps/web/test/api-keys.e2e-spec.ts` and
  `apps/web/test/weight.e2e-spec.ts` assert the upstream writes through the fault proxy's
  `receivedBodies`, including zero writes for loads, edits and expired sessions.

## Deployment

With `DEPLOY_ON_MERGE=true`, a green build of `main` can deploy to svc-master. See
[`deploy/README.md`](deploy/README.md). The rest of this section covers running the stack anywhere.

`docker-compose.yml` runs the API and the web app from the `Dockerfile` (targets `api` and `web`),
each published on the host's loopback for a tunnel or reverse proxy in front. The API runs its
migrations on startup and keeps its SQLite database in `DATA_PATH`. Put the variables in a `.env`
beside the compose file (`chmod 600`):

| Variable                         |                                                                                                                                                 |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `JWT_SECRET`                     | Required. Random, at least 32 characters (`openssl rand -hex 32`).                                                                              |
| `OCT_WEB_SECRET`                 | Required by the API. Use a distinct `openssl rand -hex 32` value. Keep it stable.                                                               |
| `API_KEY_SECRET`                 | Required. Random, at least 32 characters. Changing it makes stored API keys unreadable.                                                         |
| `OPEN_FOOD_FACTS_USER_AGENT`     | Required. Names the app and a contact to Open Food Facts, e.g. `OpenCalorieTracker/0.0.1 (https://github.com/diegoagd10/open-calorie-tracker)`. |
| `DATA_PATH`                      | Required. Host folder for the database, writable by UID 1000.                                                                                   |
| `WEB_HOST_PORT`, `API_HOST_PORT` | Host ports, 3010 and 3011 by default.                                                                                                           |
| `WEB_BIND`, `API_BIND`           | Host addresses, `127.0.0.1` by default.                                                                                                         |
| `TRUST_PROXY`                    | Express "trust proxy", `loopback, uniquelocal` by default.                                                                                      |
| `OCT_MCP_OAUTH`                  | Defaults to `off`. Only the API receives OAuth configuration.                                                                                   |

For a disposable HTTPS rehearsal, follow [the issuer and recovery procedure](deploy/README.md#rehearse-oauth-over-https)
before selecting `read`, `append` or `granular`. Keep production off. The full set of optional API variables
is in [the API environment example](apps/api/.env.example).

```bash
docker compose up -d --build
docker compose ps   # both services healthy
```

A new database sends every visitor to `/register` until the first account exists, so register
before exposing the web app. Back up by stopping the stack and copying `DATA_PATH`.

**Upgrading an existing manual login database requires the bridge release first.**
Keep automatic deployment on hold and follow [the offline conversion procedure](deploy/README.md#convert-web-credentials-in-maintenance).
The API and support tools refuse to open an unconverted database.

### Choose MCP permissions

In **Settings → API keys → Create API key**, select **MCP only** and check the tools the app needs.
Use the full key as a bearer credential at `/v1/mcp`. This key cannot be exchanged at `/v1/token`.
**Full API access** preserves the existing REST and MCP behavior. Existing keys do not change.

With `OCT_MCP_OAUTH=granular`, clients can request the same operations at `/mcp`.
Each scope is `mcp:` followed by the tool name, such as `mcp:log_food` or `mcp:get_weight_history`.
Only requested tools appear on the consent page. Select at least one. Choose **Stay connected**
separately to allow renewal. Review the result in **Settings → Connected apps**.
Changing the server mode never adds tools to an existing connection. Reconnect to approve more.
Returning to `read` or `append` retires granular grants.

`get_meals` returns only food entries. `get_daily_log` also exposes water, totals and goals.
`log_food` can create a serving size as part of a food entry. It does not grant standalone
serving size creation, editing or deletion. Supply one UUID as `requestId` per food entry and
reuse it on retries. The [operation list](packages/shared/src/mcp.ts) defines all choices.

Run `pnpm --filter api exec vp test run test/mcp-parity.e2e-spec.ts` to compare local API key and
OAuth clients on disposable databases. The test uses local client metadata and a product fixture.

### Connect a test diary

After the operator prepares the HTTPS host, follow the guide for [Claude web](docs/connect-claude.md)
or [ChatGPT web](docs/connect-chatgpt.md). Start with read access. Review each request to add
food separately. To revoke access, open **Settings** and disconnect the app under **Connected apps**.

### Update an existing stack

For later updates, replace the source with the new commit (keeping `.env` and
`docker-compose.override.yml`) and run `docker compose up -d --build`; migrations run on startup.
Tag the running images first to be able to go back.
