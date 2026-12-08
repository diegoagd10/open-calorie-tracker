# Verification

A task that changes the app is done only after verify-open-calorie-tracker passes on the final commit and `control-oct.ts publish` has put the proof on the PR. The skill is in `.claude/skills/verify-open-calorie-tracker/SKILL.md`.

Every formal verification must also pass on the final commit. They are the skills in `.claude/skills/formal-verify-*/`, and `.claude/formal-verification/check-all.ts` runs them all.

1. Run `.claude/formal-verification/check-all.ts` until it passes.
2. Commit every change, push, and open the PR. Put the last line that `check-all.ts` printed in its Verification section.
3. Run `up`.
4. Run the feature file for each feature you touched, and drive the changed behavior.
5. Run `publish --pr N`.
6. Run `down`.
7. Wait until every check on the PR is green, with no conflicts and no unanswered review comments.
8. Tell the user the PR is ready to merge. Do not merge it.

- A change to dependencies, the Dockerfile, or Compose files needs `up --docker` and every feature file.
- If a step or a PR check fails, find the cause, fix it, push, and go back to step 1. Never skip or weaken a check to make it pass. A failure is not a reason to stop and report.
- If a formal verification fails, read its SKILL.md to tell a bug in the code from a model that no longer describes it. Fix the one that is wrong, run `check-all.ts` again, and repeat until it passes. Never weaken a rule, a bound or a broken design to make it pass, and run `check.ts --confirm` only after you read the diff of the covered code.
- New commits that touch the app need a new run.
- If the change cannot affect the running app (docs, lint, CI), write `Verification: not applicable, <reason>` in the PR's Verification section.
- Contact the user before step 8 only when you need something only they can give, such as a credential, a product decision, or approval for an irreversible action. Say what you tried.
- Never delete `evidence/*` branches.

# Conventions

Follow the closest existing feature. Water entries and food entries are the usual reference.

- Services call Drizzle directly. There are no repositories, mappers or domain error classes.
- Reuse the repo's names for the same act, such as `remove` for a delete (`apps/api/src/water-entries/water-entries.service.ts`).
- Test each endpoint end to end in `apps/api/test/<feature>.e2e-spec.ts`, and check the result through another endpoint (`apps/api/test/water-entries.e2e-spec.ts`). Coverage counts e2e and unit tests and must stay at 95% statements or more (`apps/api/vite.config.ts`).
- Services throw Nest's HTTP exceptions (`NotFoundException`, `BadRequestException`, and so on). Nest's default global filter turns them into the response. Controllers have no try/catch.
- Validate input with Zod at the edge, through `apps/api/src/common/zod-validation.pipe.ts`.
- Log unexpected errors (status 500) with Nest's `Logger`, in one global filter.
- The PR evidence (the app before, the test failing, the test passing, the app after) is published by verify-open-calorie-tracker. For a change the UI doesn't show, it is the real HTTP request and response.

# Git

A worktree's local `main` falls behind. Run `git fetch`, then branch from, diff against and review against `origin/main`.

# Deployment

Read `deploy/README.md` before you change `.github/workflows/deploy.yml` or `deploy/`, debug a failed Deploy run, or change or move the production server (svc-master).

## Agent skills

### Issue tracker

Issues live in GitHub Issues for diegoagd10/open-calorie-tracker, used through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
