---
name: verify-open-calorie-tracker
description: Verify OCT features, drive custom behavior, recover a run, check formal models or publish PR evidence.
---

# Verify a change

Use Linux with /proc and ss. From the root after `pnpm install`, use `pnpm verify --help` for the current feature list. Run a focused check such as `pnpm verify daily-log-water` during development. Bare `pnpm verify` runs all scenarios, selecting Docker when required. Each uses a disposable seed, Chromium in America/New_York and real API reads. `.claude/skills/verify-open-calorie-tracker/features.ts` defines the assertions.

- Run [formal checks](../../formal-verification/README.md) independently with `.claude/formal-verification/check-all.ts`. They exercise bounded failure cases. A pass still requires reviewing the assumptions.
- Dependency, packaging, Dockerfile, Compose, framework build, migration and image startup changes require every scenario on Docker. [The planner](plan.ts) checks committed changes against origin/main. It includes API entry points, config, database and seed setup, native auth, health checks and web client configuration. Use `--docker` for uncommitted changes or new image inputs outside these areas. `--local` adds a separate diagnostic run and cannot publish or replace required Docker checks. Use the verifier's isolated overlay. Plain Compose targets production.
- Settings includes the separate local connections suites. Browser tests simulate editable grants and exercise real paused grants. API tests change live local permissions. The Claude and ChatGPT scenarios rehearse diary examples with OAuth off. [Hosted checks and recovery](../../../docs/rehearsals.md) need separate synthetic installations.

## New behavior

Use the driver when a scenario misses the change. Set `C=.claude/skills/verify-open-calorie-tracker/control-oct.ts`. Run `$C --help` or `$C click --help` for generated commands and target syntax. Keep one exported `OCT_URL` throughout.

1. Start with `$C up`, check `$C doctor`, then `$C login`. Inspect `$C snapshot` for roles, names and time zone. Use `--nth` only for duplicate targets.
2. Capture a safe before state. Drive the actual action with click, type and press. Check the resulting accessible values, errors and disabled controls. Reload and read the saved effect with `$C api GET <path>`. Setup writes cannot prove a UI write. Turn recurring cases into assertions. Include a mobile screenshot for layout changes and test touch separately.
   Check the reported HTTP status even on exit 0. Require settled actions. For unsupported input, use Playwright from apps/web and `chromium.connectOverCDP(state.cdpUrl)` with the URL in the private instance state. Drive the first tab in the default context alone. Disconnect when done. Avoid live barcode lookup. Use the API product tests with their local Open Food Facts fixture.

3. Capture the result with `$C screenshot after.png`. Use synthetic data on stable diary, Settings or Weight screens. Close credential dialogs, revoke test keys and inspect every image. For video use only filtered `captureFrame` output. Never save raw recordings, secrets, headers or redirects.
4. Run `$C down`. Inspect the printed evidence directory, PNGs and redacted `transcript.jsonl`. Inspect actual response bodies and accessibility text live. The public transcript omits them.

## Recover

Use the URL printed for the interrupted instance, even if you changed ports. Inspect `$C down --dry-run --url URL` and run `$C down --url URL` only for your own run. Retry from a fresh seed. Cleanup keeps proof. Scenario captures use a fresh run directory. For custom captures choose new names. Local builds share .next and dist, so use a separate checkout for concurrent work and keep web tests and dev servers out of this checkout during verification.

For foreign listeners choose three free consecutive ports with `export OCT_URL=http://localhost:4200`. Use the original checkout and driver for older instances. Follow startup diagnostics to the build or Docker log. For missing browser libraries use `pnpm --filter web exec playwright install --with-deps chromium`.

## Final commit

Run formal checks and `pnpm verify` on a clean, pushed PR head. `pnpm verify --pr N` runs formal checks, scenarios and publication together. For reviewed evidence already collected, use `$C publish --pr N` on the same URL after formal checks. Keep `completed.txt` with the transcript. The publisher checks the run digest, required mode, matching head, successful GET and capture hashes. Focused, local-only and completed custom checks can accompany a full run. After interruption rerun `pnpm verify`. Authenticate Git and gh before publishing. Publication replaces this commit's directory on evidence/pr-N and updates the PR block. Preserve that branch. Record the formal summary, before and after views, failing and passing tests, observed effects and any untested paths on the PR. For API-only changes include a sanitized HTTP request and response. Repeat on changes. For changes that cannot affect the app, explain why app proof is inapplicable.
