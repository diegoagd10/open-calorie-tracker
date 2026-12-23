---
name: formal-verify-save-once
description: Formally verify that one Idempotency-Key saves at most one water entry, by replaying a bounded TLA+ model on the real API and SQLite. Use before and after any change to privateChange, answerOnce, the water entry routes, water-entries.ts or the water_entry table.
---

# Formally verify that a save happens once

A request or its answer can be lost, so the browser sends the same `Idempotency-Key` again. `answerOnce` keeps the first answer in memory and gives it to every repeat. This check goes through every order of arrivals, saves, refusals, deletions and one server restart, within its bounds.

## What must hold

| Rule             | Promise                                                                             | Harm when it breaks                      |
| ---------------- | ----------------------------------------------------------------------------------- | ---------------------------------------- |
| `OneEntry`       | One user's `Idempotency-Key` creates at most one entry, also counting deleted ones. | The water of the day counts twice.       |
| `SameAnswer`     | Every repeat gets the first answer.                                                 | The page shows an entry it did not save. |
| `NoResurrection` | A repeat after the entry was deleted does not create it again.                      | Deleted water comes back.                |
| `UsersApart`     | Two users with the same `Idempotency-Key` never get each other's answer.            | One user sees another user's entry.      |

## A restart breaks save once

The first three rules hold only while the server keeps running. The answers are in memory, so a restart forgets them, and a repeat that arrives afterwards saves again:

1. The first request saves the entry, and its answer is lost.
2. The server restarts, for example in a deploy.
3. The user presses Retry. The request has the same key, and the server saves a second entry.

If the entry was deleted between steps 1 and 2, step 3 brings it back. `UsersApart` still holds. A request that the restart interrupts before its INSERT saves nothing, so its retry is safe.

The check prints these three as `KNOWN` and does not fail. It fails if one of them stops breaking, so that this section and `BROKEN_BY_RESTART` in `scripts/save-once/check.ts` stay true.

## Run it

```bash
pnpm save-once
```

It needs Java 11 or later. The first run downloads TLC 1.7.4 to `~/.cache/open-calorie-tracker` and checks its SHA-256. `scripts/check.sh` runs it too.

| Part                      | What it shows                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Model, no restart         | The four rules hold for up to 4 requests from 2 users.                                                              |
| Model, one restart        | Which rules break, for up to 3 requests, with the shortest order that breaks each.                                  |
| Broken designs            | Each rule can fail. TLC must find the break in each of the five designs.                                            |
| Replay                    | The real routes and SQLite have the state of the model after every step, for up to 3 requests and one restart.      |
| Broken copies of the code | The replay runs again with one line of `answer-once.ts` or `private-route.ts` changed, and must notice each change. |

The model is `SaveOnce.tla` in this folder. The code is in `scripts/save-once/`, because the architecture check allows no TypeScript in `.agents/`.

## Read a failure

- **A rule breaks without a restart.** The design in the model is wrong. The line lists the steps.
- **The replay differs.** The line lists the steps, and the next two compare the model with the code. If the change was not meant to alter this, the code has the bug. Otherwise update the model first, from the code and not from the result.
- **A broken design or a broken copy is not caught.** The check lost the ability to fail. Fix that before you trust a pass.

Never weaken a rule or a bound to make it pass.

## How the model maps to the code

| Model                        | Code                                                                                                        |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `ArriveOwner`, `ArriveOther` | `POST` reaches `answerOnce`. The first one with its key runs, and a repeat waits for it or gets its answer. |
| `Save1` to `Save4`           | `createWaterEntry` inserts the row, and that request and the ones waiting for it are answered.              |
| `Refuse1` to `Refuse4`       | The body is not valid. The answer is 400, and `answerOnce` forgets the key.                                 |
| `DeleteOwner`, `DeleteOther` | `DELETE` of that user's entries, each with its own key.                                                     |
| `Restart`                    | The process ends. The `Map` is empty again, unfinished requests are lost, and SQLite keeps its rows.        |
| `memory`                     | The `Map` in `answer-once.ts`.                                                                              |
| `created`, `deleted`         | The rows of `water_entry`, including the ones already deleted.                                              |

A lost request is one that never arrives. A lost answer needs no step, because the server cannot tell: a repeat can arrive after any save.

## Scope

- **Expiry and eviction are not in the model.** `answerOnce` forgets an answer after 10 minutes, or when 1000 newer requests arrive. A later repeat can then save again, as after a restart. A pass says nothing about those repeats. The owner accepted this.
- **The replay sends requests without `tap`.** The water log sends `tap`, and `logTap` answers a repeated tap with the entry it already saved, also after a restart. So `OneEntry` breaks there only when the time of the tap was moved to the edge of its day. `NoResurrection` breaks as described. `pnpm explore` checks repeated taps after the answer is forgotten.
- The replay calls the real route handlers in one process, with a SQLite file. The session, the Next.js request headers and Sentry are stand-ins. It holds the body of a request to decide when that request saves.
- In the replay a restart loads the app's code again with empty memory and keeps the database. It does not end the process.
- The app has one account today, so the second user exists only in this check.
- PATCH and repeated DELETE requests use the same `answerOnce` and are not modeled. `exploration/` covers what the dialogs do with the answers.
