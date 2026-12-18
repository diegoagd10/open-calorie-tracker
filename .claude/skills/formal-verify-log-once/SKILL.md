---
name: formal-verify-log-once
description: Verify that the Food Log and delegated MCP save each request once. Replay a bounded TLA+ model against the real API and SQLite, and drive the Food Log in Chromium. Use before and after any change to the Add food or Add water dialog, useSubmission, the `logFood` and `logWater` Server Actions, saveAction, useRequestId, requestId, insertOnce, POST /v1/food-entries, POST /v1/water-entries, the MCP tools log_food and log_water, or the food_entries and water_entries tables.
---

# Formally verify that an entry is logged once

A request or its response may be lost. A request can still arrive after the page stops waiting. The user then presses `Add` again, with the same or other values, or presses `Cancel`. This check covers every order of those events within its bounds. It also covers a family of delegated retries arriving around deletion and disconnection.

## What must hold

| Rule              | Promise                                                                             | Harm when it breaks                                                                  |
| ----------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `OneEntry`        | An Add dialog or delegated request ID creates at most one entry.                    | The calories or the water of the day count twice.                                    |
| `ShownStays`      | Once the dialog closed and the page shows the entry, the entry keeps those values.  | A late request changes the log, and the page shows other values than the day counts. |
| `ListIsTrue`      | When the dialog closes, the page shows what the database has at that moment.        | The user does not see a saved entry, and adds it again.                              |
| `OneServing`      | One delegated request ID creates at most one serving size matching the saved entry. | A retry leaves extra serving sizes in the catalog.                                   |
| `NoResurrection`  | A protected deletion keeps the entry out of the log.                                | A retry counts a deleted food entry again.                                           |
| `RevocationHolds` | A request arriving after disconnection changes neither entry nor catalog.           | A former client can still write.                                                     |

## Run it

Run this from the repo root, after `pnpm install` and `pnpm --filter web exec playwright install chromium`:

```bash
.claude/skills/formal-verify-log-once/check.ts
```

It takes about 20 seconds. It needs Java 11 or later, or mise, which installs Java. The first run downloads TLC 1.7.4 to `~/.cache/open-calorie-tracker` and checks its SHA-256. Exit code 0 means verified, 1 means a check failed, and 2 means that a tool did not run.

| Part                                     | What it proves                                                                                                                                                                                                                                                |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model of the code                        | The rules hold in every state of `LogOnce.tla` with the `Design` in `LogOnce.cfg`, for up to 3 presses or delegated submissions.                                                                                                                              |
| Replay on the real code                  | For up to 2 presses, the real `FoodLog` in Chromium and the real API have the dialog, the rows and the list of the model after every step. For up to 2 delegated submissions, the API and SQLite match the model after each arrival, deletion and disconnect. |
| Broken designs that the check must catch | Each rule can fail. `InsertEveryPress` is the code before this skill, and `AttemptWins` the code before ADR 0002.                                                                                                                                             |
| Covered code                             | The files in `coverage.json` have the content that someone last confirmed.                                                                                                                                                                                    |

## Does my change touch it?

It does when it changes a file in `coverage.json`, when it adds a way to create a food or water entry, or when it changes how the Food Log reloads.

## Read the result

Read every result with the pstack `/statechart` skill, on `LogOnce.tla`, `LogOnce.cfg` and the view `view.ts`. Work on a copy outside the repo.

- **A rule breaks in the model, and the replay passes.** The code has the bug. The failed line lists the steps, and the tests named `retries` and `is lost` in `apps/api/test` and `apps/web/test` show how to reproduce one. Report it. Do not weaken the rule.
- **The replay fails.** The message lists the steps up to the first difference, such as `food: PressAdd, Arrive1, AnswerLost, PressAdd, Arrive2`, and the diff compares the model with the dialog, the rows or the list. If the change was not meant to alter this, the code has the bug. If it was, update the model first.
- **Only the covered code fails.** The content changed, and the replay still sees the behavior of the model. Read the diff, as the next section says, and confirm it.
- **A broken design does not break its rule.** The model lost the ability to fail. Fix the model before you trust a pass.

## Update it

1. Find the last confirmed commit and read what changed since:
   ```bash
   cd .claude/skills/formal-verify-log-once
   SYNC=$(git log -1 --format=%H -- coverage.json)
   jq -r 'keys[]' coverage.json | (cd ../../.. && xargs git diff "$SYNC" --)
   ```
2. Update `LogOnce.tla` from the code, not from the result. The diary INSERT is one statement. The delegated write batch runs in one transaction. If any partial write becomes observable, split the corresponding action.
3. When a label or a button of the dialog changes, update `KINDS` and `dialogState` in `replay.spec.ts`.
4. Break the new code on purpose, such as by making `useRequestId` return a new `requestId` on each render. Run the check, see it fail, and drop the break.
5. Only when you have confirmed that the model describes the new code, run `check.ts --confirm`. It rewrites `coverage.json` when every other check passes. Commit it with the change, so that the sync commit moves.

## How the model maps to the code

| Model                                      | Code                                                                                                  |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `PressAdd`                                 | `submit` of `useSubmission`, with the `requestId` of `useRequestId`                                   |
| `Arrive1`, `Arrive2`, `Arrive3`, `Save`    | `insertOnce`, which `create` of `FoodEntriesService` and `WaterEntriesService` call                   |
| `AnswerArrives`                            | `onDone` of `useSubmission`, which closes the dialog and reloads the Food Log                         |
| `AnswerLost`, `RequestLost`, `RequestLate` | `outcomeOf` answers `failed`, when the action call or the action's API request fails                  |
| `Cancel`, `Reloads`                        | `close` of `AddWaterDialog` and `FoodDialog`                                                          |
| `rows`                                     | `food_entries` or `water_entries`                                                                     |
| `list`                                     | The Entries list, from `useDailyLog`                                                                  |
| `listIsTrue`, `travelling`                 | Nothing in the code. They record what really happens, for the rules.                                  |
| `Delegate`                                 | Resolve one OAuth actor before dispatching calls with a shared UUID.                                  |
| `Append1`, `Append2`, `Append3`            | `FoodEntriesService.append` checks the grant and writes the serving size, key and entry in one batch. |
| `RemoveEntry`, `Disconnect`                | `FoodEntriesService.remove` and `OAuthAccess.disconnect`                                              |
| `servings`, `deleted`, `revoked`           | `serving_sizes` and `serving_size_keys`, `deleted_requests` and `oauth_connections`                   |

## Scope

- One Add dialog and one user. Two dialogs have two request ids, so adding the same food in a new dialog logs it twice, as it should.
- A retry keeps the values of the first request that reaches the API, even when the user corrected them before pressing Add again. The page then shows the saved values, and the user edits the entry. `docs/adr/0002-log-an-entry-once.md` explains why.
- A request that arrives after the dialog closes is in the model for `OneEntry` and `ShownStays`. `ListIsTrue` looks only at the moment of closing, so such an entry shows after the next reload.
- Left out: deleting or editing the entry while a request of its dialog still travels, reloading the page with the dialog open, a reload that fails, and the Edit and Delete dialogs.
- The replay checks both a fresh installation and a converted database using Better Auth. Each worker closes its session, and the replay checks for leftover sessions. It runs the Server Actions in `apps/web/src/app/entries.ts` in the page, with a stub session token, and holds their API requests, so the actions and `saveAction` are replayed as they are. It does not replay the Next.js action transport, which delivers the arguments and the result unchanged or fails the call. It stubs `next/link` and `@/lib/session`.
- The legacy MCP tools call the same `create` methods. The replay does not call them, and `apps/api/test/mcp.e2e-spec.ts` covers their `requestId`. A client that sends none gets an entry for each call.
- Delegated `log_food` always requires a UUID. The replay runs each path with a 30-day grant and again with a grant that never expires. It keeps the actor to simulate requests already dispatched. Each retry proposes a different serving size. The replay checks the saved response, entry, catalog, normalized key, tombstone and connection. The HTTP tests in `apps/api/test/delegated-mcp.e2e-spec.ts` cover tool discovery and dispatch. The model stays inside the 30-day protection period.
