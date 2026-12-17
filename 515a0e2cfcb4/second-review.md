# PR #131: the second review's findings, before and after

A second review of `882e745` found 9 bugs, and its browser tests showed one more (#10). Each one now has a permanent regression test named `second review #N`. The tests landed alone in [`2bff9f9`](https://github.com/diegoagd10/open-calorie-tracker/commit/2bff9f9). The fix landed in [`515a0e2`](https://github.com/diegoagd10/open-calorie-tracker/commit/515a0e2). The same script ran on both commits: [second-review-run.sh](second-review-run.sh).

- [Output on the test commit](second-review-before.log): **16 failed**. The API had 6 failures and 11 passes. Chromium had 10 failures and 21 passes. The passes are the controls and the earlier `#N` tests.
- [Output on the fix commit](second-review-after.log): **all 48 passed** (API 17/17, Chromium 31/31)
- [check-all on the fix commit](check-all.log): `All 4 formal verifications pass.`

The API tests are in `apps/api/test/connection-regressions.e2e-spec.ts`. The browser tests are in `apps/web/test/connections.e2e-spec.ts`. The browser tests run the built web app and the real API in Chromium. A proxy between them delays, reorders or drops replies.

| # | Finding | Test | Before (`2bff9f9`) | After (`515a0e2`) |
|---|---|---|---|---|
| 1 | Retrying a refresh right after one refused during a change | API | `invalid_grant` | ✓ issued, still connected |
| 1 | Restoring a tool after a refresh refused during its removal | API | `invalid_grant`, and the app was disconnected | ✓ issued, still connected |
| 2 | A client that echoes the announced scope, then the owner switches tools | API | tools/list 401, while Settings showed `log_water` | ✓ same as Settings |
| 2 | A client that narrowed its own scope | API | `[get_meals]`, while Settings showed `[get_meals, get_weight_history]` | ✓ same as Settings |
| 2 | An app connected before tool switches | API | no `log_water` after the owner turned it on | ✓ |
| 3 | A switch turned on then off | Chromium | the server and the page ended on | ✓ off |
| 3 | Everything, then Read only | Chromium | every tool, including the deletes | ✓ read only |
| 4 | Replies arriving out of order | Chromium | the page off, the server on | ✓ equal |
| 5 | Reloading while a change is on its way | Chromium | the page on, the server off | ✓ equal |
| 5 | Reloading right after each click, with 100 ms latency | Chromium | the page differed in 10 of 10 tries | ✓ 0 of 10 |
| 6 | A saved change whose reply is lost | Chromium | "Couldn’t update Claude’s access. Try again." | ✓ no alert |
| 6 | Following that advice | Chromium | the change was undone | ✓ kept |
| 7 | A tab that regains focus | Chromium | still showed the old access | ✓ current |
| 8 | A legacy client echoes the scope a refresh announced | API | `invalid_scope` | ✓ issued |
| 9 | A tab loaded before the deploy lists the connections | Chromium | `GET /api/connections` 404 | ✓ 200, old shape |
| 10 | A change refused because the app reconnected | Chromium | no message | ✓ "Claude reconnected. Showing its current access." |

## Root cause and fix

**OAuth (1, 2, 8).** The issued token's scope acted as a ceiling: what an app could use was the token's scope intersected with the grant. Clients routinely send back the scope we announce. Doing that narrowed them for good, so Settings showed tools the app could not use (2, 8). A refresh could also be refused after Better Auth had already rotated the token. The client then lost the new pair, and its retry failed or disconnected it (1).

In `granular` mode, Settings alone now decides an app's tools. The token's own scope no longer narrows them. A refresh drops the client's `scope` parameter before it reaches the issuer, so a retry within the grace window always matches. The reply announces the grant's current tools, so nothing is refused after rotation. `read` and `append` modes are unchanged. Two things follow:

- Apps connected before this version get the tools the owner turns on. The old "reconnect once" limit is gone.
- In `granular` mode an app can't narrow itself below what Settings grants.

**Settings page (3 to 7, 9, 10).** The page sent changes in parallel, so the server applied them in arrival order. It trusted its own copy of the tools over the server's. The fix:

- Changes go one at a time, in click order.
- The switches show the server's last reply plus the changes still queued.
- A change not yet confirmed stays in `sessionStorage` for 30 s, so a reloaded page sends it again. The change is idempotent.
- A failed or lost reply reloads the list. An error shows only if the server differs from what was asked.
- A 404 says the app reconnected.
- Focus reloads the list.
- `GET /api/connections` is back for pages loaded before the deploy.

## In the real app

[second-review-live.jsonl](second-review-live.jsonl) shows the real app at `515a0e2` in `granular` mode. A real public OAuth client connected with PKCE and consent. After each change in Settings, it called `tools/list` with the same token:

- The client asked for only `mcp:get_meals` on refresh and still got all 15 tools.
- Meals: View off gave 14 tools. Water: Log off gave 13.
- The client echoed the announced scope on refresh and kept the same 13.
- Water: Log back on gave 14.
- Everything, then Read only, gave 7.
- `/api/connections` returned the old response shape.

Each time, `tools/list` matched the Settings list. The screenshots are in this folder.

Not covered by a test: two opposite clicks on one switch followed by an immediate reload. The old page's request can land after the new page sends its copy again.
