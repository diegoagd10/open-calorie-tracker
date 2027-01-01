<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Language

Write repository content in English regardless of the conversation language. This includes file names, identifiers, UI and API messages, tests, documentation, skills, commit messages, PR titles and descriptions, and generated reports. Reply in the user's preferred language in chat. Preserve proper names, external identifiers and data that must use another language for localization or testing.

Run `node scripts/english-only.ts` to check tracked and unignored files and branch commits against `origin/main`. Pass file paths to check only those files, including draft PR text or reports outside the checkout. CI also checks the PR title and description on edits and pushes. The check skips generated Drizzle files, the lockfile and binary contents.

The check uses English and Spanish dictionaries for individual words and language detection for longer passages. Review short or ambiguous text manually. For a false positive, verify the spelling and add only the specific term to `projectTerms` in the script and explain it in the PR. That file is a guard, so the owner approves the term. A commit message that fails cannot be repaired: the check prints how to start again on a new branch.

## Comments

Don't write comments in code, scripts, workflows or config. Names and structure should explain the code, and the why belongs in the commit message or PR description, where reviewers read it. Only keep what tools need: shebangs, `/// <reference>` and `@vitest-environment`. `scripts/no-comments.ts` fails `scripts/check.sh` and CI on any other comment, including directives that hide errors, such as `@ts-expect-error` or `eslint-disable`. Exceptions live in `scripts/allowed-directives.json`.

## Skills

When /d-in-your-own-words appears anywhere in a request, read only [that guide](.agents/skills/d-in-your-own-words/SKILL.md) and wait for confirmation before opening any other skill, inspecting the project or executing the task.

Skills live in `.agents/skills/<name>/SKILL.md`, where Codex reads them. `.claude/skills` is a symlink to that folder so Claude reads the same files, which means a skill created or edited through either path is shared automatically. Never replace the symlink with a real folder or keep a second copy, because the two agents would drift apart. `scripts/skills-in-sync.ts` fails `scripts/check.sh` and CI when a skill is visible to only one of them.

Use `node scripts/skills-in-sync.ts --catalog` to discover D-Stack commands. For a broad goal use [/dstack](.agents/skills/dstack/SKILL.md). Direct commands bypass coordination. For multiple commands open one guide at a time, finish its deliverable before reading the next guide and follow [composition](.agents/references/composition.md) before starting. Run [the evaluation](.agents/evals/scenarios.md) when changing orchestration.

## Pull requests

Before creating any PR, including a draft, or updating its description or branch, follow [.agents/skills/d-pr/SKILL.md](.agents/skills/d-pr/SKILL.md). Include the E2E test changes in the PR body even when all counts are zero. This applies to direct PR requests as well as d-implement. CI runs `scripts/check-pr-images.ts`, which fails when a page, an API route or a script changes and its `### UI`, `### API` or `### Terminal` heading in Verification has no image that loads.

| Pull request rule                                                       | Enforced by                  |
| ----------------------------------------------------------------------- | ---------------------------- |
| Link to the image commit and remove `pr-evidence/` from the final diff. | `scripts/check-pr-images.ts` |

## Review guidelines

Before reviewing a pull request, read and follow [REVIEW.md](REVIEW.md) from the PR's base revision.

## What needs the owner

A pull request can merge without the owner when every check is green, including `guard changes`. That check runs main's copy of `scripts/guard-changes.ts`, so a pull request cannot change its own judge. It is red until the owner adds the label `guard-change-approved` when a pull request does any of these:

- It changes a file in `scripts/guard-files.json`, which decide what the checks do, where the data lives and which pages open without a session. In `orval.config.ts` and `pnpm-workspace.yaml` you can change the lines that `scripts/guard-free-lines.json` describes: one line per feature, and one version per override.
- It changes `package.json` beyond package versions, or brings a package from outside the registry or under another name.
- It has a line that can lose or expose data, as listed in `scripts/critical-rules.ts`: where the data is saved, code that deletes it, who can enter, the passkeys, outside apps, error reports and package protection. `.github/workflows/critical-changes.yml` writes those lines at the top of the pull request description with a 🚨, so the owner sees them in a large diff. Run `node scripts/critical-notice.ts` to see the notice for your commits. Never write, edit or remove it by hand.
- It adds a file outside `app/`, `e2e/`, `drizzle/`, `.agents/` and the scenarios and models in `exploration/`.
- It has a migration that `scripts/pr-door.ts` calls a one-way door.
- It changes or removes a line in an existing spec or scenario, or adds one inside an existing test, helper or scenario, because that changes what the app promises. A hook such as `test.beforeEach` added next to existing tests counts too, and so does any file that the scenarios share. New specs and scenarios need no approval, and neither does moving a constant to a helper file and importing it.

Deleting a test, or removing a check from one, also needs a reason. The check `lost tests` runs main's copy of `scripts/lost-tests.ts`, which compares every spec and scenario with main and names each one that lost something:

- A test that is still there but checks nothing, is turned off, or can end before its checks always fails. No label approves it. Fix the test, or delete it when the app should stop promising that.
- A deleted test, or one with fewer checks, needs a reason in the pull request description, under `## Removed tests`: ``- `login > cannot sign in`: <why the app no longer promises it>``. The name of a group covers its tests. Without a reason it fails whatever the label. With one it passes, and the owner decides if the reason holds when `guard changes` asks for their label. If you cannot give a real reason, restore the test.

Renaming a test, moving it, sharing its checks in a helper and adding checks pass. The script reads the code without running it, so it does not notice a check that accepts any text, one check replaced by another, or a faked answer from the app.

Never add the label `guard-change-approved` yourself. Ask for it once, when the pull request is final, because it covers one commit.

- Auto-merge: two-way door, not a draft, same repository, fewer than 200 added and deleted lines.
- Auto-merge still waits for `guard changes`, including `guard-change-approved` when that check asks for it.
- A push to `main` updates open auto-merge pull requests when GitHub can merge `main` in without a conflict.

## Architecture

Each feature is a route group in `app/`, like `app/(daily-log)/`, holding its pages and `api/` handlers. Every other file lives in a `_components/` folder (React components, `.tsx`) or a `_lib/` folder (logic, `.ts`). Where that folder sits says who uses the code: `app/_shared/` the whole app, `app/(domain)/_shared/` the features of one domain, `app/(feature)/` that feature only, for example `app/_shared/_lib/database.ts` and `app/(settings)/_components/log-out-button.tsx`. Run `node scripts/check-architecture.ts --rules` before adding or moving files. The rules live in that script, which fails `scripts/check.sh` and CI when one is broken.

In `app/` and `proxy.ts`, inline a private top-level function when its only runtime reference is a direct call. The check ignores type references and excludes recursive functions, exports and functions passed as values. Run `node scripts/check-single-use-functions.ts` to see the definition and call locations. This check is required by `scripts/check.sh` and CI.

Declare each constant and helper once. In `app/`, `e2e/` and `exploration/`, `scripts/check-copies.ts` fails when two files declare the same constant, or the same function under any name, and lists every copy. It ignores types and spacing. Export one and import it: `e2e/page.ts`, `e2e/requests.ts`, `e2e/clock.ts`, `e2e/water.ts` and `e2e/meals.ts` hold what the specs share. The specs cannot import from `app/`, so a value that both need is written once in each.

## API and data flow

Read data in a Server Component and refresh it with `router.refresh()`. Never load it with `useEffect`, a handwritten `fetch`, `EventSource`, `WebSocket` or `sendBeacon`, a query library or a GET route. Do not load or change server data in `useLayoutEffect` or `useEffectEvent`. Restore unsaved device state only in the listed pending hooks. Mark a meal seen with a Server Action from the page, not from a layout effect. Change data with a Server Action in `_lib/<name>-actions.ts`. Use an API route instead only for a reason that `openapi.yaml` states in `x-why-api` on the feature's tag. `quick-repeats` means people save several times in a row, and Next.js sends Server Actions one at a time. `outside-client` means something other than our pages calls it. A feature uses Server Actions or the API, never both.

`openapi.yaml` is the source of the API, so change it first. `pnpm generate` runs orval, which writes each feature's client and models to `app/(feature)/_lib/api/` from the tag listed for it in `orval.config.ts`. `dev`, `build` and `models` run it too. Git ignores that folder and nobody edits it by hand. A route takes its input from those models and only returns `privateChange<operationIdResponse>(…, Model)`, where `Model` is the generated model of its answer, or nothing for a 204. It checks the session, checks each answer against that model before sending it, and answers a repeated `Idempotency-Key` with the first answer, from memory, for 10 minutes. `/api/docs` shows the contract.

Every error is a problem from `openapi.yaml`, sent as `application/problem+json` (RFC 9457) with `status`, `code` and `detail`. Callers read `code`, and `detail` is a sentence for people. `invalid_input` also lists each wrong field in `errors`. To add one, declare its schema with its own `code`, list it in `Problem`, and add a shared response under `components/responses`. Every operation documents 400, 401 and 500, because `privateChange` can answer them. A route reads its body with `readBody` and answers a missing item with `notFound`. Let unexpected errors throw: `privateChange` reports them to Temps and answers 500. In the browser, turn a failed answer into an error with `apiFailure`. That file is the only place that turns each `code` into the text people see, and TypeScript fails when a code has none. `useSubmission` hands that text to the dialog, which only shows it.

The linter rules in `vite.config.ts` and `scripts/check-api.ts` enforce this in `scripts/check.sh` and CI. A new reason for an API route means editing the check, so the owner sees it in the review.

## Outside apps

The owner can connect an app such as Claude, which then calls the tools at `/mcp` with an OAuth token. `app/(mcp)/mcp/route.ts` is the only route outside the contract, because MCP clients send neither the session cookie nor `Idempotency-Key`. `scripts/check-api.ts` names that file, and adding another means editing the check.

- Better Auth is the OAuth server. It asks for a sign-in, shows `/connect`, and issues and renews the tokens. Don't write any of it by hand.
- `app/_shared/_lib/outside-apps.ts` lists the apps that can ask for access, copied from the document each one publishes at its `client_id`. The app never downloads those documents.
- A feature keeps its tools in `_lib/mcp/<name>-tools.ts`, for example `app/(daily-log)/_lib/mcp/water-tools.ts`. They return `answerTool(…)`, which reports an unexpected error and hides its details. Register a tool only when the app has its scope.
- To give another feature tools, write that file, add its register function to `MODULES` in the route, and add its scopes with the text people read in `app/_shared/_lib/outside-scopes.ts`. The scopes are shared because sign-in, `/connect` and Settings use them. `scripts/check-architecture.ts` fails when tools live elsewhere, when the route misses a module, or when any other file imports another feature's tools.
- Every tool that changes data needs a scenario in `exploration/` that calls it with `callTool()`. `scripts/check-tool-scenarios.ts` fails without one, and when a tool with `readOnlyHint: true` calls code that changes data.
- `withOutsideAccess` checks on every request that the app is still connected. Disconnecting in Settings stops its tokens at once, and connecting again doesn't bring them back. An app never gets more than the current consent allows.
- All of this is on only when `BETTER_AUTH_URL` is set. Without it `/mcp` answers 404 and Settings shows nothing about it.

## TypeScript contracts

Declare concrete parameter and return types on named functions and methods. Callbacks can use concrete contextual types and React components can infer JSX returns. Put named data models in the nearest shared owner's `.model.ts` file. A private `Props` or `ComponentNameProps` type or interface can stay in the component's `.tsx` file when its only reference is the first parameter of that React component. Move it to a model file when it is exported or reused. Use TypeScript for internal models and validate incoming JSON with a named Zod schema. Keep E2E models in `e2e/`, separate from application code. Only model files in E2E may import Zod there.

Run `pnpm models` to check signatures and model placement, or `pnpm models --audit` to generate a searchable `signature-audit.html`. Generate a model with `pnpm model WeightEntry amount:number --for app/_shared/_lib/private-route.ts proxy.ts`, passing the actual consumer paths. Use `pnpm model --internal` for a TypeScript model without runtime validation. The generator never overwrites a file.

## Database

The app reads and writes SQLite only through Drizzle, never with hand-written SQL, so every query is built and parameterized by the ORM. Only `app/_shared/_lib/database.ts` opens the driver, the schema lives in `app/_shared/_lib/schema.ts`, and `pnpm exec drizzle-kit generate` writes migrations into `drizzle/`. `scripts/check-migrations.ts` fails when the schema has changes without a migration, or when a migration that main already has changes. `scripts/no-raw-sql.ts` fails `scripts/check.sh` and CI on raw SQL strings, driver calls such as `run()`, `all()`, `prepare()` and `exec()`, the `sql` tag and driver imports anywhere else; `node scripts/no-raw-sql.ts --rules` lists them.

Save every write of one change in a single `db.batch([…])`, so a failure never leaves half of it. `scripts/check-atomic-writes.ts` fails when a function writes more than once outside a batch, also in a transaction, because another write at the same time then fails with `SQLITE_BUSY`. It reads one function at a time, so it does not see two calls to functions that each write. Store decimals as integers in the smallest unit, such as tenths or hundredths, and round once, when you show them. `scripts/check-exact-numbers.ts` fails on a `real` or `numeric` column. It does not look inside JSON columns.

`DATABASE_URL` is optional. Without it the app uses `file:data/sqlite.db` and creates `data/`, which git ignores, so `pnpm dev`, the verify skill and cloud sessions need no setup. The Docker image sets `DATABASE_URL=file:/data/sqlite.db`. Mount a persistent volume at `/data`. The app applies the migrations in `drizzle/` when it first opens the database.

## Days and unsaved changes

The day on the screen decides where an entry goes, never the server's clock. The `today` cookie carries the device's date and time zone to the server. The `still-today` cookie expires at midnight on the device, so without it the server knows that date may be old and also looks at its own clock. The `Today` component refreshes the page when the day or the time zone changes. Never reload the page for that, because a reload drops what the server hasn't saved. A new entry sends `tap`, with the time and the day the person saw, and `tapTime` keeps its time inside that day. Saving the same tap twice returns the first entry.

The `logged_at` columns only accept a `LoggedAt`. `tapTime` makes one inside the day of the tap. Any other time must be at most 25 hours ahead of the server, because a day lasts that long when the clocks go back. A route turns the text it receives into one with `readLoggedAt`, which answers 400 when the day has not begun. Everything else uses `toLoggedAt`. TypeScript fails when a time reaches the database without that check, so never write `as LoggedAt`. The linter rejects every `as` in `app/` except `as const`.

Until the server confirms a change made with one tap, keep it on the device with `app/_shared/_lib/pending.ts`, so it survives a closed page. Logging out forgets all of it. `experimental.useOffline` in `next.config.ts` makes a refresh wait for the connection. Without it Next.js reloads the page, and the browser shows its error page.

## Authentication

Better Auth with its passkey plugin handles every part of authentication: challenges, verification, sessions and cookies. The app only wires it up in `app/_shared/_lib/auth.ts`: one account, created by the first passkey registered on `/register`, `proxy.ts` sending each request to the page its state allows, and the pages. Don't write authentication logic by hand.

An entry code signs in without a passkey. Better Auth's one-time token plugin creates, stores and uses it: only its hash is in the database, it works once, for 30 minutes, and logging out where it was created cancels it. It continues the session that created it, so logging out in one place logs out the other.

Pages are private by default. New pages need no registration or session check in the page component. Only `/login` and `/register` are available without a session, depending on whether an account exists. The proxy returns 401 for signed-out API requests outside Better Auth. Keep session checks at the point of access to private data and inside server actions.

Two checks keep it that way. `scripts/check-scoped-data.ts` reads the code and fails when a query is not limited to a `userId` that comes from the session, such as the one from `ownerId()`. A function can receive it in a parameter named `userId`, except in a page, a route or a `'use server'` file. `scripts/check-private-pages.ts` starts the built app and fails when any page or route answers a request without a session. A page that is public on purpose goes in its `OPEN_WITHOUT_SESSION` list, which needs the owner. The first does not see data kept in the server's memory. The second opens each address without a query, so it does not see a page that opens only with one.

- `BETTER_AUTH_URL` sets the fixed public URL in production, for example `https://calories.example.com`. Passkeys are bound to its host name, so changing it later makes the existing passkeys stop working. Create an entry code in Settings before the change, and use it on `/login` at the new address to sign in and create a passkey there. Setting the old URL again makes the old passkeys work again. Without it the app only accepts requests to `localhost`, on any port, which is what dev and the tests use. It must start with `https://`, except on `localhost`.
- `SETUP_CODE` is the secret that `/register` asks for, so that a stranger can't create the only account while the database is empty. Without it, registration is closed when `BETTER_AUTH_URL` is not on `localhost`, and open on `localhost`. Use a long random value, such as the one from `openssl rand -base64 24`. It has no use once the account exists.
- `BETTER_AUTH_SECRET` is optional. Without it the app generates a random secret on first start and keeps it in the database.

## Vulnerabilities

`scripts/check-vulnerabilities.ts` runs `pnpm audit` on the whole lockfile in `scripts/check.sh` and CI. When it reports a vulnerability, fix it in the change you are working on, in its own commit, even if you did not touch dependencies. When the change also has specs, commit the specs first. Update the package that brings the vulnerable one. If that is not possible, `pnpm audit --fix` adds an override to `pnpm-workspace.yaml`.

When no fix is published, replace the package. If the app is safe meanwhile, add the advisory to `accepted-vulnerabilities.json` with its `id`, `package`, a `reason` and an `until` date at most 14 days away, and say so in the PR. Malware is never accepted. The check also fails when an entry expires, a fix is published or the entry stops being needed. Without a connection it only warns, and CI fails.

`.github/workflows/vulnerabilities.yml` repeats the check on `main` every day and scans the Docker image for high and critical vulnerabilities that have a fix. It keeps one open issue, "Vulnerabilities on main", and closes it when everything is clean. For the image, rebuilding on the latest base image is usually the fix.

pnpm refuses versions published less than a day ago and versions with weaker proof of origin than earlier ones. Workflows pin each action to a full commit SHA, because a tag can be moved to malicious code.

## Error tracking

The app reports errors to Temps through the Sentry SDK, from the browser in `instrumentation-client.ts` and from the server in `instrumentation.ts`. Both read `NEXT_PUBLIC_SENTRY_DSN` and report nothing without it. Never hardcode the DSN. Next.js copies the value into the browser code during `pnpm build`, so the build needs it too. Temps passes it to the build and to the running app when the project uses its Next.js preset. Two optional variables from Temps make reports arrive when the DSN has an address that only the Temps machine can use, such as `127.0.0.1`. `NEXT_PUBLIC_SENTRY_TUNNEL` is a path on the app's own address that the browser sends to, and the build needs it. `SENTRY_DSN` is the address for the server, read while the app runs. For local development put `NEXT_PUBLIC_SENTRY_DSN` in `.env`, which git ignores.

Reports show our own files and lines because the image keeps the source maps. The server reads its own maps, so its reports and logs already have the right names. For browser errors, Temps copies the maps from `.next/static` in the image on every deploy. It looks for the script's name plus `.map`, but Next.js names each map on its own, so `next.config.ts` makes a copy with the name that Temps expects. The maps are public, like this repository. `SENTRY_RELEASE` gives each report its version, and the `Dockerfile` must declare it with `ARG` or the build cannot read it. Do not turn on the upload of the Sentry plugin: the build cannot reach Temps, so it waits two minutes and deletes the browser maps.

Reports and logs must not hold personal data. `app/_shared/_lib/reported-data.ts` lists what the SDK may collect, and TypeScript fails when an SDK update adds a kind of data that the list does not decide. `patches/drizzle-orm@0.45.4.patch` removes the values of a failed query from its error, because those include session tokens. When you update `drizzle-orm`, create the patch again for the new version.

In the browser, pass every caught failure that people see as a message to `Sentry.captureException`. `instrumentation-client.ts` drops the known answers from the API, which are `ApiFailure` errors. Reports made without a connection wait in the browser until the app opens with one.

`e2e/error-reporting.spec.ts` starts a stand-in for Temps on port 3201, so its build needs that address. `scripts/check.sh` sets it. To run the specs by hand, build with `NEXT_PUBLIC_SENTRY_DSN=http://test@127.0.0.1:3201/1 pnpm build` first.

## Tests

There are two kinds of tests and no unit tests, which the architecture check rejects.

| Kind        | Folder         | Command        | Answers                                                              |
| ----------- | -------------- | -------------- | -------------------------------------------------------------------- |
| End-to-end  | `e2e/`         | `pnpm test`    | Does the app do this for a person in the browser or for a caller?    |
| Exploration | `exploration/` | `pnpm explore` | Does this promise hold in every order in which the network can fail? |

Write an end-to-end spec for every behavior. Add an exploration scenario when a feature changes data, because a request can be lost, an answer can be lost after the server saved, and the user can press again. When exploration finds a broken order, write that order as an end-to-end spec too, so the fix is checked on the screen.

### End-to-end

Every spec in `e2e/` runs with `pnpm test` against the production build from `pnpm build`.

Specs come first, so the owner can review them at the end and see how each one changed. For a new feature, write its specs, adjusting existing ones if the feature changes what they expect, and commit them on their own. Then implement until they pass, without waiting for a review. When a spec fails, change the app. If the spec itself is wrong, fix it in its own commit whose message explains why, then keep implementing. A commit never mixes specs with other files, and a refactor or bug fix never changes specs. `scripts/e2e-guard.ts` fails `scripts/check.sh` and CI when a commit mixes them or when specs change in a branch that didn't start with them. A revert doesn't repair a mixed commit, and agents can't rewrite history, so the guard prints how to start again on a new branch. Agents can't edit `playwright.config.ts`.

Start a simulated clock with `installClock` from `e2e/clock.ts`, never with `page.clock.install`. Playwright gives the same timer ids to the page and to the hidden frame that Sentry uses, so Sentry could cancel a timer of the app. Real browsers don't do this.

Each test run starts the app on an empty SQLite database at `e2e.sqlite`, passed as `DATABASE_URL`. `e2e/registration.spec.ts` runs first and registers the passkey, in Chromium's virtual authenticator, that the other specs sign in with.

### Exploration

`pnpm explore` runs the app's real request functions, routes, Server Actions and database code in one process, with an in-memory SQLite database and no browser. Each request is answered, loses its answer after the server handled it, or never arrives. The runner repeats every scenario until it has tried every combination for up to four presses, and prints the shortest one that breaks the rule. Only the network, the session, Sentry and the Next.js request functions are stand-ins.

To cover a feature, add `exploration/<feature>.scenarios.ts` and export `scenarios`. Each one has a name, the rule in a sentence, and a `run` that does what the user does. Call `choose` for each thing the user can decide, wrap each request in `succeeds`, and return a sentence when the rule is broken. Nothing else changes: the runner finds the file, the routes and the Server Actions, and fails when one of them has no scenario. Keep feature code out of the other files in that folder.

Exploration doesn't run React, so check what the screen shows with an end-to-end spec. A scenario controls time with `setClock` and `letTimePass` from `exploration/clock.ts`. It doesn't cover two requests running at once or a server restart. For saves, `pnpm save-once` covers both with a formal model, described in [formal-verify-save-once](.agents/skills/formal-verify-save-once/SKILL.md). Run it when you change how a repeated request is answered.

## Shared UI

Follow [DESIGN.md](DESIGN.md) when adding UI. Run `node scripts/check-design.ts` to verify component boundaries and approved presentation.

Format every number, date and time with `app/_shared/_lib/formatters.ts`, and add a new date style to its list. It reuses each formatter, because creating one for every meal ran the server out of memory. The linter rejects `Intl` and `toLocaleString` in the rest of `app/`.
