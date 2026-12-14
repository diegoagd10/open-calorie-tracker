# Account recovery

After recovery the owner can log in with the current password, read the same diary and disconnect apps. A revoked session must stay anonymous.

## Sub-features

- `owner-login` checks the active owner before and after ending a session.
- `retired-session` checks that the API rejects the old session while the browser still has the cookie.
- `restored-grants` checks that earlier grant approvals cannot return after data recovery.

## How to get to it (user POV)

- Log in and follow Settings from the Food Log. Review the username and connected apps.
- After logging out, sign in again using the latest password. Verify the current diary.

## Driving it with control-oct

Start with a fresh instance and a passing `doctor`. This block verifies the owner and session checks on a disposable installation. The API logout leaves a stale browser cookie for the next session read.

```bash
C=.claude/skills/verify-open-calorie-tracker/control-oct.ts
$C login
$C api GET /v1/session                  # authenticated
$C click link "Settings"
$C snapshot                             # Profile, Username ana
$C screenshot recovery-settings.png
$C api GET /v1/settings/profile         # ana
$C api GET /v1/settings/connections     # disabled, no connections
$C api POST /v1/logout                  # 204
$C api GET /v1/session                  # anonymous despite the stale cookie
$C login
$C snapshot                             # Food Log
$C screenshot recovery-login.png
$C api GET /v1/settings/profile         # ana
```

Both profile reads must show the same owner. The revoked browser session cannot authenticate the next request. The final screenshot shows the newly authenticated Food Log.

To exercise recovery itself, run `deploy/test-calorie-deploy` in the checkout. It checks recovery holds on temporary databases. Then follow the [operator procedure](../../../../deploy/README.md#recover-after-physical-data-loss) on two isolated synthetic copies, one converted from the bridge and one freshly registered.

1. Create two API keys and approvals for both test clients. Save a consistent backup. Change the password, remove a key, disconnect one grant and add a diary entry. Preserve the current database and journal separately.
2. Start a compatible image on the latest data. Confirm the recent entry and the valid key still work and that the old credentials fail.
3. Reconcile the separate restored copy with the current data while ingress remains closed. Invalidate restored sessions, grants and old JWTs, rotate secrets and reprovision the reader. Confirm the original cutover timestamp, one native account per owner and intact references.
4. Recheck both login paths and the diary. Require denial of old credentials, including access and refresh, and verify the retained key with REST and MCP. A newly approved app must be able to read. Return to `off`, remove that grant in Settings and recheck the owner.

## Gotchas

- A normal image rollback keeps the latest database and secrets. Never restore older credentials to solve an image failure.
- Never use a live owner, production database or active tunnel for a destructive drill. Record only counts, timing, image digests, status and pass or fail.
- Keep a hold outside SQLite whenever the latest password, revocations or cutoff cannot be verified.
