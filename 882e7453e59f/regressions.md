# PR #131: the 12 review findings, before and after

Each finding has a permanent regression test named after it (`#1` … `#12`). The tests landed alone in [`10f2bb1`](https://github.com/diegoagd10/open-calorie-tracker/commit/10f2bb1) and the fix in [`882e745`](https://github.com/diegoagd10/open-calorie-tracker/commit/882e745). The same script ran on both commits: [run-regressions.sh](run-regressions.sh).

- [Output on the test commit](regressions-before.log): **16 failed**
- [Output on the fix commit](regressions-after.log): **16 passed**

| # | Finding | Test | Before (`10f2bb1`) | After (`882e745`) |
|---|---|---|---|---|
| 1 | A narrowed refresh regains wider scope on the next refresh | API, granular | `mcp:get_meals mcp:log_water offline_access` instead of `mcp:get_meals offline_access` | ✓ |
| 1 | Same, append mode | API | `meals:read meals:append offline_access` instead of `meals:read offline_access` | ✓ |
| 2 | A stale tab restores a revoked tool | API | 400: the API only accepted a whole tool list | ✓ |
| 2 | Same, two real tabs | Web, Chromium | `delete_water_entry` came back | ✓ |
| 3 | A retry inside the grace window after a change during rotation | API | 400 instead of 200 with the same pair | ✓ |
| 4 | A refresh asking only for `offline_access` | API | 200 with an unusable token instead of 400 | ✓ |
| 4 | A refresh whose requested tools the owner turns off meanwhile | API | 200 with an unusable token instead of 400 | ✓ |
| 5 | Reloading while changes are on their way | Web | The grant kept `delete_water_entry` | ✓ |
| 6 | A saved change whose reply is lost | Web | The switch showed `off` although the server had saved `on` | ✓ |
| 7 | A delayed refresh reply announces revoked tools | API | `scope` still listed `mcp:get_weight_history` | ✓ |
| 8 | A legacy client refreshing with its original scope after an edit | API | 400 instead of 200 | ✓ |
| 9 | The previously deployed web build reads the connections list | API | The old schema rejected it: `scopes` missing, `tools`, `offline` and `editable` unexpected | ✓ |
| 10 | Disconnecting another app during a pending change | Web | The switch showed `on` though the server had turned it off | ✓ |
| 11 | One switch per tool | Shared + Web | 14 switches instead of 15 | ✓ 15 |
| 12 | Read-only server text | Web | "Choose which tools each app can use." | ✓ "Review which apps can access your account." |

## Root cause and fix

Most of the OAuth findings (1, 3, 4, 7, 8) came from one design choice. The PR rewrote the scopes of tokens already issued each time the owner changed a tool. That undid a client's own narrowing. It broke Better Auth's retry, which compares the rotated token's scopes. It also left replies that announced the wrong tools.

The fix never rewrites an issued token. A token keeps the scope the client asked for. What the app can use is that scope intersected with the owner's grant, at use time and at delivery. A refresh that would leave no usable tool gets `400 invalid_scope` and keeps the connection.

The web findings (2, 5, 6, 10) came from sending the whole tool list from a local copy. Each switch now sends only its change, `{"changes": {"log_water": true}}`. The server applies it atomically and replies with the resulting tools, which the page adopts. The page no longer queues changes, so a reload can't drop one.

`GET /v1/settings/connections` keeps the shape that `main` returns (9). The new page reads `GET /v1/settings/connections/tools`. `get_meals` has its own Meals row (11). A server that doesn't allow changes keeps the old text (12).
