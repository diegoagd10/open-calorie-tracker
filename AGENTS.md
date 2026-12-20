<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Comments

Don't write comments in code, scripts, workflows or config. Names and structure should explain the code, and the why belongs in the commit message or PR description, where reviewers read it. Only keep what tools need: shebangs and directives like `@ts-expect-error` or `eslint-disable`. `scripts/no-comments.ts` fails `scripts/check.sh` and CI on any other comment.

## Skills

Skills live in `.agents/skills/<name>/SKILL.md`, where Codex reads them. `.claude/skills` is a symlink to that folder so Claude reads the same files, which means a skill created or edited through either path is shared automatically. Never replace the symlink with a real folder or keep a second copy, because the two agents would drift apart. `scripts/skills-in-sync.ts` fails `scripts/check.sh` and CI when a skill is visible to only one of them.

## Architecture

Each feature is a route group in `app/`, like `app/(hello)/`, holding its pages, `api/` handlers and `_private` folders. Run `node scripts/check-architecture.ts --rules` before adding or moving files. The rules live in that script, which fails `scripts/check.sh` and CI when one is broken.

## Tests

Every test is an end-to-end Playwright spec in `e2e/`, run by `pnpm test` against the production build from `pnpm build`. There are no unit tests, and the architecture check rejects them.

Specs come first. For a new feature, commit its specs before changing any other file, push, open a draft pull request and stop so the owner can review them. A new page or route needs at least one new spec. Once the branch changes anything outside `e2e/`, its specs are locked, and specs already on main are always locked: `.claude/hooks/e2e-lock.sh` blocks the edit, and `scripts/e2e-guard.ts` fails `scripts/check.sh` and CI. When a spec fails, change the app until it passes. If a spec is wrong, stop and explain why to the owner, who is the only one that fixes it. Agents can't edit `playwright.config.ts`.
