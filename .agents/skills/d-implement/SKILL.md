---
name: d-implement
description: Implement an approved change through verification and authorized delivery, leaving independent review and merge to the owner.
disable-model-invocation: true
---

# Implement

For multiple commands, follow [composition](../../references/composition.md) first.

Work from the approved requirements and acceptance criteria on a dedicated branch. Preserve unrelated changes. Read AGENTS.md and the relevant installed Next.js guide. Run node scripts/check-architecture.ts --rules before adding or moving files. Read .agents/references/evidence.md before changing behavior.

Before writing specs or code for a shared rule or abstraction, walk through .agents/references/software-design.md. Use the omission scenario to choose an observable acceptance criterion within the approved scope. Include the result in the verification report. Keep hypothetical extensions out of the product and follow the spec rules below.

## Choose the path

- New feature or changed behavior. Write or adjust Playwright E2E specs first. Commit only specs before implementation. Build and run the relevant tests against production. Capture the expected failing assertion now. Resolve setup errors or an unexpectedly passing test before proceeding. Implement in separate commits, rerun the same tests and capture green. Fix the app when tests fail. If a feature spec is genuinely wrong, correct it in a separate spec-only commit explaining why and continue without waiting for review.
- Bug fix or refactor. Keep specs unchanged. Reproduce the bug or establish baseline behavior, then verify the fix or equivalence. If the expectation itself appears wrong, document the discrepancy for a separate decision. Never change behavior just to satisfy a mistaken assertion.
- Tooling or documentation. Check the affected workflow directly. Avoid unrelated application specs or staged failures.

## Check the language

Before each commit, review file names, identifiers, strings, tests, documentation, skills and the proposed commit message against the Language section of AGENTS.md. Run `node scripts/english-only.ts`. Before publishing, check the draft PR title, description and report with the same command followed by their file paths. Read the text for missed translations, including short phrases. Correct violations before publishing.

## Deliver

Continue through verification without pausing between commits. Run bash scripts/check.sh and follow .agents/skills/d-verify/SKILL.md on the final change. Reuse that verification if explicitly requested in the same sequence. Keep the original red evidence. Resolve failures in scope and disclose remaining gaps.

Prepare the HTML verification report and a brief handoff with the original requirements, acceptance criteria, base and head for a fresh reviewer. Follow [d-pr](../d-pr/SKILL.md) to prepare the description and verify the published rollback assessment, diagrams, E2E section and evidence on creation and subsequent updates. Only when the owner authorizes publication, push the feature branch and open a PR with the scope, decisions, tests and output, accessible evidence, risks and rollback. Respect repository permissions. If publication is unavailable, give the precise blocker and prepared PR text.

Leave review to a fresh session running d-review. Never approve or merge your own change. Address confirmed findings in the implementation session and reverify affected behavior.
