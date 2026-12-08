---
name: diego-mode
description: "Work in Diego's style on open-calorie-tracker. Use when the user types /diego-mode or asks to work the way Diego does."
disable-model-invocation: true
---

# Diego mode

## Show code, not prose

The user decides by looking at code. A table or paragraph that describes code doesn't let them judge it.

- To present a design or compare options, show signatures only, in this order: controller method, service method, then the database table it touches. Add a box-and-arrow diagram of how the classes connect.
- To compare options, put them side by side, with the same parts in the same order for each.
- Render the comparison as an HTML page (`html_preview`, then `html_render`). Keep text outside the code to one line per decision.
- Give every claim about the repo a `file:line` and the snippet.

## Follow what the repo already does

Consistency with existing code decides most questions, not taste.

- For each decision, find how the closest feature already does it (water entries and food entries are the usual reference). Show that snippet next to your choice.
- Departing from the existing pattern needs a reason the user can see in the code.
- Use names that explain themselves. Reuse the names the repo uses for the same act (`remove` for a delete in `water-entries.service.ts:60`). A name like `WeightEntriesRepository` that the user has to ask about is wrong.
- Add no layer the repo doesn't have. Services call Drizzle directly. There are no repositories, mappers or domain error classes.

## Tests

- Test each endpoint end to end through the public API in `apps/api/test/<feature>.e2e-spec.ts`. Check the result through another endpoint, not by reading the table (`water-entries.e2e-spec.ts:226`).
- Write a unit spec only for a pure helper that the e2e tests can't reach, or that has too many cases for e2e. Coverage counts both kinds of test and must stay at 95% statements or more (`apps/api/vite.config.ts:33`).
- Write the failing test first, in its own commit, before the fix or feature.

## Errors and logging

- Services throw Nest's HTTP exceptions (`NotFoundException`, `BadRequestException`, and so on). Nest's default global filter turns them into the response, like a Spring exception handler. Controllers have no try/catch.
- Validate input with Zod at the edge, through `common/zod-validation.pipe.ts`.
- Log unexpected errors (status 500) with Nest's `Logger`, in one global filter. Don't add logs anywhere else unless the user asks or a bug needs them.

## Evidence in the PR

Every PR shows that the change worked, in this order:

1. The app before the change, from `origin/main`.
2. The new test failing.
3. The implementation.
4. The test passing, and the app after the change.

For UI changes, the evidence is screenshots. For a change the UI doesn't show, it is the real HTTP request and response against the running app, before and after (for example 404 before, then 204 and the day gone from the history). Publish it with `verify-open-calorie-tracker` (`.claude/skills/verify-open-calorie-tracker/SKILL.md`).
