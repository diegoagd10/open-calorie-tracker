# Web sessions

A signed-in owner can open the Food Log. Nest can distinguish a valid browser session from a missing or stale one, and clients can repeat a logout after losing the response.

## Sub-features

- `session` returns `setup` on an empty installation and `anonymous` on an installation with an account and no valid web session. Only a valid web session returns `authenticated`.
- `logout` asks the provider to end the current web session. Retrying the request returns 204.

## How to get to it (user POV)

- Open the Food Log after logging in.
- Choose `Log out` in the header to clear the browser cookie.

## Driving it with control-oct

Start with a fresh instance and a passing `doctor`. The two API writes exercise the logout endpoint directly. The last click clears the browser cookie.

```bash
C=.claude/skills/verify-open-calorie-tracker/control-oct.ts
$C login
$C snapshot                             # heading "Food Log"
$C api GET /v1/session                  # 200 {state: authenticated}
$C api GET /v1/settings/profile         # 200 {username: ana}
$C screenshot session.png
$C api POST /v1/logout                  # 204, empty body
$C api POST /v1/logout                  # 204 again
$C click button "Log out"               # url /login
$C doctor                               # opens and closes a separate session
```

The snapshot and screenshot show the Food Log for the authenticated owner. Both logout requests return 204. The browser returns to the login form.

## Gotchas

- `api` uses the browser cookie. Run both requests before choosing `Log out`.
- The manual provider uses stateless JWTs. A 204 acknowledges the request. A copied JWT can remain valid until it expires.
- The session API tests cover an empty database, anonymous access, expired credentials, and API keys and tokens.
