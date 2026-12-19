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

Code is organized by feature. Each feature is a route group in `app/`, such as `app/(meals)/`, holding its pages, `api/` route handlers, `_lib/`, `_components/` and colocated tests. A domain such as `app/(auth)/` groups sub-features like `(authentication)` and `(authorization)`, and its `_shared/` holds code only those sub-features use. Code for features with no common domain goes in `app/_shared/`. A feature never imports another feature. Read `ARCHITECTURE.md` before adding or moving files. `scripts/check-architecture.ts` fails `scripts/check.sh` and CI when a file is misplaced or an import crosses a feature boundary.
