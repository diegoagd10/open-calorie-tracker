<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Before finishing

- Install with `pnpm`.
- Run `npm run check` (format, lint, TypeScript).
- Then run the Playwright spec for the area you changed, after `pnpm build`: `npx playwright test e2e/daily-log.spec.ts`.
- Leave the full e2e suite to CI (`pnpm test`).
- Full local gate: `bash scripts/check.sh`.
- No unit tests. Do not add a unit test runner. Architecture rejects tests outside `e2e/`.
- Specs need a production build: `NEXT_PUBLIC_SENTRY_DSN=http://test@127.0.0.1:3201/1 pnpm build`.

## Language

- Write repository content in English. Reply in the user's language in chat.
- Check: `node scripts/english-only.ts`. Pass file paths for drafts.
- False positive: add only that term to `projectTerms`. The owner approves it.
- A failing commit message cannot be repaired. The script prints how to start again.

## Skills

- If `/d-in-your-own-words` appears, read only [that guide](.agents/skills/d-in-your-own-words/SKILL.md) and wait.
- Skills live in `.agents/skills/<name>/SKILL.md`. `.claude/skills` is a symlink. Do not copy it.
- Catalog: `node scripts/skills-in-sync.ts --catalog`. Broad goal: [/dstack](.agents/skills/dstack/SKILL.md).
- Multiple commands: one guide at a time, then [composition](.agents/references/composition.md).
- Orchestration change: [evaluation](.agents/evals/scenarios.md).
- Enforced by `scripts/skills-in-sync.ts`.

## Pull requests

- Follow [.agents/skills/d-pr/SKILL.md](.agents/skills/d-pr/SKILL.md), including E2E counts of zero.
- Review from the base revision: [REVIEW.md](REVIEW.md).
- PR images: `scripts/check-pr-images.ts`.

## What needs the owner

`guard changes` runs main's `scripts/guard-changes.ts`. It stays red until the owner adds `guard-change-approved` when the PR:

- Changes a file in `scripts/guard-files.json`. Free lines: `scripts/guard-free-lines.json`.
- Changes `package.json` beyond package versions, or brings a package from outside the registry or under another name.
- Has a line listed in `scripts/critical-rules.ts`. See `node scripts/critical-notice.ts`. Never edit the CI notice.
- Adds a file outside `app/`, `e2e/`, `drizzle/`, `.agents/` and `exploration/` scenarios and models.
- Has a migration that `scripts/pr-door.ts` calls a one-way door.
- Changes or removes a line in an existing spec or scenario, or adds one inside an existing test, helper or scenario.

Lost tests: `scripts/lost-tests.ts`.

- A remaining test that checks nothing, is off, or can end before its checks always fails. No label approves it.
- A deleted test, or one with fewer checks, needs `## Removed tests` and a reason: ``- `login > cannot sign in`: <why>``.
- Never add `guard-change-approved` yourself. Ask once, when the PR is final. The label covers one commit.
- Auto-merge: two-way door, not a draft, same repository, fewer than 200 added and deleted lines.
- Auto-merge still waits for `guard changes`, including `guard-change-approved` when that check asks for it.
- A push to `main` updates open auto-merge pull requests when GitHub can merge `main` in without a conflict.

## Where things live

- Feature: `app/(daily-log)/` pages and `api/`. Components: `_components/*.tsx`. Logic: `_lib/*.ts`.
- Scope examples: shared across the app `app/_shared/`, within a domain `app/(auth)/_shared/`, within a feature `app/(daily-log)/`.
- Schema: `app/_shared/_lib/schema.ts`. Driver: `app/_shared/_lib/database.ts`. Migrations: `drizzle/`.
- API contract: `openapi.yaml`. Generated clients include `app/(daily-log)/_lib/api/` and `app/_shared/_lib/api/` (gitignored). Docs: `/api/docs`.
- Specs: `e2e/`. Shared spec helpers: `e2e/page.ts`, `e2e/requests.ts`, `e2e/clock.ts`, `e2e/water.ts`, `e2e/meals.ts`.
- Scenarios: `exploration/<feature>.scenarios.ts`.
- MCP tools: `_lib/mcp/<name>-tools.ts`. Route: `app/(mcp)/mcp/route.ts`. Scopes: `app/_shared/_lib/outside-scopes.ts`.
- Auth wiring: `app/_shared/_lib/auth.ts`. Formatters: `app/_shared/_lib/formatters.ts`.
- UI: [DESIGN.md](DESIGN.md). Models: nearest `.model.ts`. E2E models stay in `e2e/`.

## Enforced rules

- Architecture and file placement: `node scripts/check-architecture.ts --rules`.
- Inline a single-use private function: `scripts/check-single-use-functions.ts`.
- Declare each constant and helper once: `scripts/check-copies.ts`.
- API contract and data flow: `scripts/check-api.ts` and `vite.config.ts`.
- Signatures and model placement: `pnpm models`.
- Migrations match the schema: `scripts/check-migrations.ts`.
- No hand-written SQL: `node scripts/no-raw-sql.ts --rules`.
- One change, one `db.batch`: `scripts/check-atomic-writes.ts`.
- Integers, no `real`/`numeric`: `scripts/check-exact-numbers.ts`.
- Queries limited to session `userId`: `scripts/check-scoped-data.ts`.
- Pages closed without a session: `scripts/check-private-pages.ts`.
- No comments: `scripts/no-comments.ts`.
- Shared UI: `node scripts/check-design.ts`.
- Scenario for every writing MCP tool: `scripts/check-tool-scenarios.ts`.
- Specs before implementation: `scripts/e2e-guard.ts`.
- Known vulnerabilities: `scripts/check-vulnerabilities.ts`.
- Tool versions: `scripts/tool-versions.ts`.
- Unused files and exports: `fallow`.
- Unused E2E helper properties: `scripts/check-unused-properties.ts`.
- Guard lists for Claude and Codex: `scripts/guard-lists.ts`.

## Unenforced rules

- Specs first, in their own commit. Agents cannot edit `playwright.config.ts`.
- Specs cannot import from `app/`. A shared value is written once in each place.
- Start a simulated clock with `installClock` from `e2e/clock.ts`.
- Read in a Server Component. Change with a Server Action unless `openapi.yaml` has `x-why-api`.
- Change `openapi.yaml` first. Do not edit generated `api/` files.
- Do not write authentication by hand. Better Auth owns it.
- The day on the screen decides the entry. Do not reload the page to change the day.
- `logged_at` takes a `LoggedAt` from `tapTime`, `readLoggedAt` or `toLoggedAt`. Never `as LoggedAt`.
- Keep an unconfirmed tap in `app/_shared/_lib/pending.ts`.
- Format numbers, dates and times with `app/_shared/_lib/formatters.ts`.
- Add an exploration scenario when a feature changes data.
- Run `pnpm save-once` when changing how a repeated request is answered. See [formal-verify-save-once](.agents/skills/formal-verify-save-once/SKILL.md).
- Never hardcode the Sentry DSN. Recreate `patches/drizzle-orm@0.45.4.patch` when updating `drizzle-orm`.
- New public pages go in `OPEN_WITHOUT_SESSION` in `scripts/check-private-pages.ts` and need the owner.

## Days, auth and deploy

- `today` and `still-today` cookies carry the device day. `Today` refreshes; it does not reload.
- Pages are private by default. Only `/login` and `/register` open without a session.
- `DATABASE_URL` is optional. Default: `file:data/sqlite.db`. Docker: `file:/data/sqlite.db` on volume `/data`.
- `BETTER_AUTH_URL` is the production URL. Passkeys bind to its host. Without it, only `localhost`.
- `SETUP_CODE` unlocks `/register` while the database is empty.
- `BETTER_AUTH_SECRET` is optional.
- `/mcp` is on only when `BETTER_AUTH_URL` is set.
- Changing `BETTER_AUTH_URL` breaks existing passkeys until the old URL is restored or a new passkey is created with an entry code.
