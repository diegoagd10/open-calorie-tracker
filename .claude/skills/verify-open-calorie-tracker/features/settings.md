# Settings

Settings lives at `/settings`. `Profile` shows the username and changes the password. `Daily goals` sets the targets that the Food Log measures each day against. `Weight goal` sets the starting and goal weight, which [Weight goal](./weight-goal.md) covers. `API keys` creates keys that let other apps use the account, and revokes them. `Connected apps` lists apps you approved, lets you turn each app’s MCP tools on or off, and lets you disconnect each one separately.

## Sub-features

- `profile-username` shows the username in a disabled field.
- `password-change` changes the password from the `Change password` dialog and confirms `Password changed.` in Profile.
- `daily-goals` saves the changed goals, and the Food Log measures against them.
- `api-key-create` creates a named key with an expiry of 30 days, 90 days, 1 year, or never, and shows the full key once in `Key created`.
- `mcp-only` requires at least one operation and restricts the key to those tools on `/v1/mcp`.
- `api-key-use` lets an app exchange a full-access key for an access token at `POST /v1/token`. The list then says when the key was last used.
- `api-key-revoke` revokes a key after the `Revoke this key?` confirmation. The key stops working at once.
- `connected-apps` shows each app’s approval date, expiry and offline access. With access paused, it stays visible until the last app is disconnected.
- `connection-tools` shows each app’s tools as a matrix of switches, one row per area and one column each for View, Log, Edit and Delete. Each switch is one tool. Each change sends only what changed, with `PATCH /v1/settings/connections/<grantId>` and `{ "changes": { "<tool>": true | false } }`. A page sends its changes one at a time in click order, and the switches show the last reply `{ "tools": [...] }` plus the changes still queued. A change that would leave no tool returns 409 and keeps the grant. Changes made in another tab are kept, and a tab reloads the tools when it regains focus with nothing queued. A reload while a change is on its way replays it from `sessionStorage` (for 30 seconds), and another app’s disconnect doesn’t lose it. If a reply fails or is lost, the page reloads the tools and shows an alert only when the server differs from what the owner asked for. A change refused with 404 because the app reconnected shows “<app> reconnected. Showing its current access.” and the new connection. In `granular` mode the app gets exactly the tools Settings allows on its next request, without reconnecting, also when it connected before tool switches existed; a refresh ignores the client’s `scope` and reports the grant’s tools in `scope`. Settings alone decides the tools, so an app can’t narrow itself below what Settings allows. `Everything` and `Read only` are pressed when they match exactly. The last tool can’t be turned off. Only a server running OAuth in `granular` mode can change tools (`editable` true in `GET /v1/settings/connections/tools`). Otherwise the switches are disabled, the presets are hidden, the section reads “Review which apps can access your account.” and `PATCH` returns 409. `GET /v1/settings/connections` and the web route `GET /api/connections` keep their older shape with `scopes` for a tab loaded before the deploy.

## How to get to it (user POV)

- Choose the `Settings` link in the header of the Food Log or Weight.
- On `/weight` without a weight goal, choose the `Settings` link in the notice.

## Driving it with control-oct

Preconditions:

- A fresh `up`. The seed user has the default goals and no API keys.

```bash
C=.claude/skills/verify-open-calorie-tracker/control-oct.ts
TODAY=$(TZ=America/New_York date +%F)
$C login
$C click link "Settings"                # url /settings; textbox "Username" [disabled]: ana
$C api GET /v1/settings/connections | node -e 'const {status, body} = JSON.parse(require("fs").readFileSync(0)); if (status !== 200 || body.enabled !== false || body.connections.length !== 0) process.exit(1)'
$C type textbox "Calories" 1850.5
$C snapshot                             # Calories retains 1850.5 and the daily goals cannot be saved
$C screenshot settings-invalid-goal.png
$C type textbox "Calories" 1600
$C type textbox "Water" 80
$C press Enter                          # submits the Daily goals form
$C snapshot                             # form "Daily goals" shows "Daily goals saved."; textbox "Water": "80"
$C api GET /v1/settings/daily-goals     # water 80, the others unchanged
$C click button "Create API key"
$C type textbox "Name" Shortcuts
$C click radio "30 days"
$C click button "Create key"            # dialog "Key created": textbox "Your API key" holds the full key
$C click button "Done"                  # list "API keys": "Shortcuts New", "Never used"
KEY=$($C api GET /v1/settings/api-keys | node -e 'let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => console.log(JSON.parse(s).body[0].key))')
$C api POST /v1/token --body "{\"apiKey\": \"$KEY\"}"   # status 200: an app traded the key for a token
$C goto /settings
$C snapshot                             # "Created today · Last used just now · Expires <date>"
$C click button "Revoke"
$C click button "Revoke key"            # "No API keys yet"
$C api POST /v1/token --body "{\"apiKey\": \"$KEY\"}"   # status 401: the revoked key is refused
$C click button "Change password"
$C type textbox "Current password" correct-horse-battery-staple
$C type textbox "New password" battery-horse-staple-2
$C type textbox "Confirm new password" battery-horse-staple-2
$C click button "Change password"       # the dialog closes; Profile has status "Password changed."
$C screenshot settings.png
$C login                                # exits 1: login as ana failed: Invalid username or password
$C login --password battery-horse-staple-2
$C snapshot                             # Food Log: Water "0 fl oz / 80 fl oz"
$C api GET "/v1/daily-log?date=$TODAY&timeZone=America/New_York"   # goals.water 80
```

End state that proves it works:

- `settings.png` shows `Password changed.` in Profile and the Water goal of 80.
- `GET /v1/settings/daily-goals` and the Food Log both show the Water goal of 80.
- `POST /v1/token` takes the key while it exists and refuses it once revoked.
- The old password fails at `/login` and the new one logs in.

On a fresh instance, exercise the MCP-only flow. Capture the selection before submitting. Never capture the generated secret or a key preview.

```bash
C=.claude/skills/verify-open-calorie-tracker/control-oct.ts
$C login
$C click link "Settings"
$C click button "Create API key"
$C type textbox "Name" "Water tracker"
$C click radio "MCP only"
$C click checkbox "Log water"
$C snapshot
$C screenshot mcp-water.png
$C screenshot mcp-water-mobile.png --mobile
$C click button "Create key"
$C click button "Done"
$C goto /settings
$C api GET /v1/settings/api-keys | node -e 'const {status, body} = JSON.parse(require("fs").readFileSync(0)); if (status !== 200 || body.length !== 1 || JSON.stringify(body[0].operations) !== JSON.stringify(["log_water"])) process.exit(1)'
$C click button "Revoke"
$C click button "Revoke key"
$C api GET /v1/settings/api-keys
```

For a separate check, use a fresh local verification instance with two synthetic approvals for the seed user. Use the two grants from `apps/web/test/connections.e2e-spec.ts` as the fixture, with Claude allowed `get_meals` and `get_food_entry` (Meals: View and Food: View) and ChatGPT allowed those plus `log_food` and offline access. Leave OAuth off. The ordinary fresh seed has no connected apps.

```bash
C=.claude/skills/verify-open-calorie-tracker/control-oct.ts
$C login
$C click link "Settings"
$C press End
$C snapshot                            # both clients, each with a disabled tool matrix
$C screenshot connections.png
$C screenshot connections-mobile.png --mobile
$C api GET /v1/settings/connections/tools   # editable false; Claude's tools are get_meals, get_food_entry
$C api PATCH /v1/settings/connections/<Claude grantId> --body '{"changes":{"get_food_entry":false}}'   # 409
$C click button "Disconnect Claude"
$C screenshot connections-confirm.png --mobile
$C click button "Keep connected"
$C click button "Disconnect Claude"
$C click button "Disconnect"
$C goto /settings
$C press End
$C snapshot                            # only ChatGPT remains
$C screenshot connections-reloaded.png
$C api GET /v1/settings/connections     # enabled false, one connection for ChatGPT
```

With OAuth off the switches can’t be driven live. `apps/api/test/connection-tools.e2e-spec.ts` drives `PATCH` on a real issuer in granular mode: it narrows and widens the same bearer token’s tools, refreshes, and changes tools while a refresh is in flight. `apps/api/test/connection-regressions.e2e-spec.ts` covers narrowed and echoed refreshes, stale tabs, retries in and after the grace window, refreshes during a change, late replies, legacy grants and the older web build. `apps/web/test/connections.e2e-spec.ts` drives the switches, presets, last-tool lock, out-of-order and lost replies, reloads, focus, reconnects and stale tabs in Chromium. To drive them by hand against a real client, connect Claude in `granular` mode through [the HTTPS rehearsal](../../../../deploy/README.md#rehearse-oauth-over-https), turn `Water: Log` off in Settings, and check that the client’s next `tools/list` drops `log_water` without reconnecting.

When running an older web build, keep the updated API available. The owner can use the same web session to list connections and send `DELETE /v1/settings/connections/<grantId>`. Use only the returned grant ID for the chosen app. A repeated delete returns 204 and leaves a later approval intact.

## Gotchas

- Daily goals take whole numbers. Typing `1850.5` leaves the value visible and blocks saving. Weight goals allow one decimal place with either a comma or a point.
- Settings has two buttons named `Save`, one in Daily goals and one in Weight goal. Press `Enter` in a field of the form you mean.
- `Change password` names both the button in Profile and the dialog's submit button. While the dialog is open, `click` finds only the one in the dialog.
- After the password change, the `login` check of `doctor` fails, and `login` without `--password` fails too. Run `up` again before the next feature.
- `GET /v1/settings/api-keys` returns each full key, because the list copies it again. The transcript redacts them, but a screenshot does not. Never take a screenshot of the open `Key created` dialog.
- An API key does not work as a bearer token on the REST routes, which answer 401. Exchange it at `POST /v1/token`, or send it as the bearer token of `POST /v1/mcp`, the MCP endpoint.
- An expired key shows only `Delete`, which deletes it without asking.
