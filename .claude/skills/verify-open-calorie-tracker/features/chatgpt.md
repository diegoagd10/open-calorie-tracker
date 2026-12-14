# Verify ChatGPT web

A diary owner can grant meal access to ChatGPT, decline a request, allow a single food entry and revoke access from OCT. Only an authorized hosted run establishes compatibility.

## Sub-features

- `identity` checks the client metadata, resource challenge, redirect and issuer.
- `read` verifies the owner’s local breakfast and refuses changes.
- `append` checks explicit approval and protects a retry from creating a second entry.
- `renew` exercises refresh, disconnection and reconnection.

## How to get to it (user POV)

- Follow [the ChatGPT connection guide](../../../../docs/connect-chatgpt.md) from the approved test account.
- Start a private chat with the connection selected. Review each permission in OCT before approving.
- To remove access, open **Settings → Connected apps** in OCT.

## Driving it with control-oct

Start a clean default instance with a passing `doctor`. This local control creates a recognizable meal through the UI and checks that the owner has no connected apps. The local command never sends data to ChatGPT.

```bash
C=.claude/skills/verify-open-calorie-tracker/control-oct.ts
TODAY=$(TZ=America/New_York date +%F)
$C login
$C click button "Add food"
$C type textbox "Food" "Greek yogurt"
$C type combobox "Serving size" cup
$C click button "Create “cup”"
$C type textbox "Calories per serving" 125
$C click button "Add 125 kcal"
$C snapshot
$C screenshot chatgpt-breakfast.png
$C api GET "/v1/daily-log?date=$TODAY&timeZone=America/New_York"
$C click link "Settings"
$C snapshot
$C screenshot chatgpt-settings.png --mobile
$C api GET /v1/settings/connections
```

Expect one entry for Greek yogurt at 125 kcal in the diary and the API. Settings must show the same profile and no Connected apps section. The last response must have `enabled: false` and an empty `connections` list.

Repeat the following hosted checks separately with one converted and one newly registered Better Auth owner on the dedicated rehearsal host. Use synthetic data only. Give each owner a different breakfast and compare both diaries after each operation.

1. Start in `read`. The unauthenticated POST to `/mcp` must answer 401 with the protected resource metadata challenge. Check discovery, the exact client and callback, PKCE S256, the resource ending in `/mcp` and the returned `iss` ending in `/api/auth`. Compare the setup panel with the registered callback. Verify ChatGPT follows the challenge and that OCT accepts the signed `private_key_jwt` assertion at exchange and renewal. Record only the result.
2. Cancel first and check for `access_denied` with no code or saved connection. Reconnect with `meals:read` and `offline_access`. Ask for breakfast today. Compare the name, time zone, portion and calories. Ask to delete it. The meal must remain.
3. Have the operator enable `append` on the same URL. Reconnect with **Log food** unchecked. Ask to add an apple. No entry may appear. Reconnect again and grant `meals:append` explicitly. Ask “Add one apple with 80 kcal.” Review and confirm one call. Verify the diary increased by exactly one entry.
4. Use the rehearsal client harness to repeat `log_food` with the same request UUID. Confirm the same entry ID and no extra serving size. If the hosted client does not expose the ID for the rehearsal, mark that step pending. A second prompt can generate a different ID.
5. With an active grant, wait for access expiry in staging. Confirm a read succeeds after refresh with no password prompt and the same permissions. Disconnect ChatGPT in OCT. Verify access and refresh fail and a direct `log_food` call cannot add an entry. An independently approved second client should retain access. Mark that check pending if it is unavailable.
6. Reconnect for one final read, disconnect in OCT and remove the private test installation. Return the rehearsal host to `off`. For each owner record the UTC date, SHA, client plan, protocol version, HTTP outcomes, counts and reviewed screenshots. Report pending cells separately.

## Gotchas

- A simulated profile, a green local recipe or public discovery alone cannot verify ChatGPT web.
- Stop if a provider asks for an API key, proposes a different callback or offers only public distribution.
- Never capture credentials, raw headers, authorization queries, callback URLs, key material or a real diary. Keep network timing, metadata resolution and human approval time separate from server latency.
