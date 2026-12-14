# Web sessions

A signed-in owner can open the Food Log. Nest can distinguish a valid browser session from a missing or stale one, and clients can repeat a logout after losing the response.

## Sub-features

- `session` returns `setup` on an empty installation and `anonymous` on an installation with an account and no valid web session. Only a valid web session returns `authenticated`.
- `navigation` checks the web session once when opening a page. If Nest is unavailable, the browser shows `Try again` and keeps the diary hidden.
- `logout` asks the provider to end the current web session. Retrying the API request returns 204. The browser clears the cookie even if Nest is down and warns when it cannot confirm logout on the server.

## How to get to it (user POV)

- Open the Food Log after logging in.
- Follow the Settings link. If the session check fails, choose `Try again` once the server is available.
- Choose `Log out` in the header to clear the browser cookie. Press Back and check that the Food Log stays hidden.

## Driving it with control-oct

Start with a fresh instance and a passing `doctor`. The two API writes exercise the logout endpoint directly. The last click clears the browser cookie.

```bash
C=.claude/skills/verify-open-calorie-tracker/control-oct.ts
$C login
$C snapshot                             # heading "Food Log"
$C api GET /v1/session                  # 200 {state: authenticated}
$C api GET /v1/settings/profile         # 200 {username: ana}
$C screenshot session.png
$C click link "Settings"                # url /settings
$C snapshot                             # heading "Settings"
$C screenshot session-settings.png --mobile
$C api POST /v1/logout                  # 204, empty body
$C api POST /v1/logout                  # 204 again
$C click button "Log out"               # url /login
$C goto /                               # exits 1: redirected to /login with no session
$C doctor                               # opens and closes a separate session
```

The screenshots show the Food Log and Settings for the authenticated owner. Both logout requests return 204. Opening the Food Log again returns to the login form.

## Gotchas

- `api` uses the browser cookie. Run both requests before choosing `Log out`.
- Logout revokes the current Better Auth session. A web JWT from before conversion always leads to the login form, even if its signature and expiry are still valid. After login, use the native session to open the same diary.
- Use `pnpm --filter web exec vp test run test/session.e2e-spec.ts test/logout.e2e-spec.ts` for Back, the opaque cookie, request counts, interrupted logout and retry. The tests isolate API failures in a local proxy. Run them separately from the live instance because both use the same Next build directory.
- The session API tests cover an empty database, anonymous access, expired credentials, and API keys and tokens.
