# Using AuthModule in a feature

Suppose you want to show a water entry to the person who logged it. `AuthModule` tells your controller who made the request. Your feature decides which entries that person can read.

## What your controller receives

A guard runs before your controller method. Import `AuthModule` in the feature's Nest module and apply `@UseGuards(AccessTokenGuard)` to the controller. Without the guard, importing the module alone leaves the endpoint public.

```text
Request  ──▶  AccessTokenGuard
```

If the request has a valid web session, the controller can read the caller's ID with `@UserId()`. A request without a valid credential gets `401` before your method runs.

```text
Request  ──▶  AccessTokenGuard  ──▶  Controller receives @UserId()
```

The URL tells you which entry the caller wants. Only the guard can tell you who is asking. The [water service](../apps/api/src/water-entries/water-entries.service.ts) looks up both IDs together. If the entry belongs to someone else, the caller gets `404`.

```text
Request  ──▶  AccessTokenGuard  ──▶  Controller receives @UserId()  ──▶  find(userId, entryId)
```

## What your page needs

A page such as `/water-amount/1` already matches the [Next.js page proxy](../apps/web/src/proxy.ts). The proxy uses `GET /v1/session` to decide where the visitor goes.

| Session state   | What the visitor sees      |
| --------------- | -------------------------- |
| `setup`         | The registration page      |
| `anonymous`     | The login page             |
| `authenticated` | The requested private page |

If the session check is unavailable, the visitor gets `503`. The proxy skips paths starting with `/api/` or `/_next/` and paths containing a dot.

Imagine the owner opens the page and then logs out in another tab. The page is still open. The next request for data must check the session again.

Your component calls [sendRequest](../apps/web/src/components/requests.ts). The Next.js route uses [relayWithSession](../apps/web/src/app/api/relay.ts) to forward the session to the guarded endpoint. If the session has ended, the request returns `401` and `sendRequest` takes the visitor to login.

## Who else can use the endpoint?

A guarded route with no scope on its method or controller accepts only web sessions. A scope is a named permission. Adding `@RequiresScope('water-entries:read')` also admits scripts with a REST token that carries that permission. A valid token without permission gets `403`.

A method's scope overrides the controller's scope. For example, the [water controller](../apps/api/src/water-entries/water-entries.controller.ts) requires write access by default. Its `find` method declares read access instead.

OAuth lets the owner approve tools for a connected app such as Claude or ChatGPT. That approval applies to the Model Context Protocol endpoint at `/mcp`. It gives the app neither a browser session nor permission to call your REST route.

## What changes with a new sign-in method?

Imagine adding a **Sign in with your organization** button. The water page and controller can stay unchanged if the new method starts a web session that `AuthModule` recognizes.

The existing `POST /v1/login` accepts a username and password. It has no input for an external provider's response. A new provider needs a sign-in flow in `AuthModule` that verifies the identity and associates it with the existing owner. There is no provider registration call for a feature to make today.

The existing [login route](../apps/web/src/app/api/login/route.ts) shows the contract for a successful password login. Nest returns a [LoginResponse](../packages/shared/src/auth.ts) with an `accessToken`. Next.js starts the browser session and returns `204`. Feature code never needs to decode the credential.

You can check a new method through the same public behavior.

1. Sign in with the new method. Expect `GET /v1/session` to report `authenticated` for the resulting session.
2. Open a private page. Expect to see the same owner's entries as after password login.
3. Log out. Expect the old credential to get `401` on the protected endpoint.
4. Try an unknown identity in a signed-out browser. Expect the session to remain `anonymous`.

[Build the protected page and test both kinds of REST access](auth-tutorial.md).
