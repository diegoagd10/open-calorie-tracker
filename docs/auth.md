# How sign-in and OAuth work

Authentication tells Open Calorie Tracker who made a request. Authorization decides what that caller can do. When you sign in, the website gets a session. When you connect an app, OAuth lets you grant that app specific permissions without giving it your password.

## How the browser signs in

The login form sends your username and password to Next.js.

```text
Browser  ── POST /api/login ──▶  Next.js
```

Next.js validates the form and forwards it to Nest. [AuthService](../apps/api/src/auth/auth.service.ts) limits attempts by IP address and normalized username. It asks [WebProvider](../apps/api/src/auth/web/web-provider.ts) to check the credentials.

```text
Browser  ── POST /api/login ──▶  Next.js  ── POST /v1/login ──▶  Nest
```

[AuthModule](../apps/api/src/auth/auth.module.ts) selects Better Auth as the provider. A successful sign-in returns a web session. The session pairs a verified user ID with a credential that starts with `oct_web_`. Nest returns that credential as `accessToken`.

```text
Browser  ── POST /api/login ──▶  Next.js  ── POST /v1/login ──▶  Nest
Browser  ◀── 204 + cookie ─────  Next.js  ◀── accessToken ─────  Nest
```

[Next.js sets the cookie](../apps/web/src/lib/session.ts) with `HttpOnly`, `Secure`, and `SameSite=Strict`. The browser sends the cookie automatically. Page JavaScript cannot read it.

## Why a page and its data need separate checks

Suppose you open `/weight`. The [Next.js proxy](../apps/web/src/proxy.ts) asks Nest for `GET /v1/session`. Only Nest knows whether the session is still valid. An earlier version could show the diary during an API outage. [PR #81](https://github.com/diegoagd10/open-calorie-tracker/pull/81) explains why the proxy now waits for Nest.

- If no account exists, the proxy sends you to `/register`.
- If an account exists and you have no valid session, the proxy sends you to `/login`.
- If you have a valid session, the proxy lets you open the page.
- If Next.js cannot determine the session state, it returns `503`.

The proxy skips paths that start with `/api/` or `/_next/` and paths that contain a dot. A script can also call Nest directly. Even an open page can outlive the session.

[AccessTokenGuard](../apps/api/src/auth/access-token.guard.ts) checks each protected REST request. A controller opts in with `@UseGuards(AccessTokenGuard)`. The guard reads one bearer credential. It sends an `oct_web_` credential to the provider for validation. Otherwise it verifies a signed token issued by `POST /v1/token` in exchange for a full API key.

A missing or invalid credential gets `401`. For a valid credential, [allowsRoute](../apps/api/src/auth/policy/actors.ts) checks the route's permission, called a scope. A web session passes this check. An API key token needs a matching scope or gets `403`. A method's scope overrides the controller's scope. With neither scope, only web sessions pass.

The guard identifies the caller. The service still has to check who owns the row. In [the water controller](../apps/api/src/water-entries/water-entries.controller.ts), `@UserId()` comes from the verified caller. The URL supplies only the entry ID.

## What happens when you connect an app

Here Open Calorie Tracker issues tokens to a client such as Claude. The client uses the Model Context Protocol (MCP) to call tools such as `log_water`. OAuth is off by default. The [API startup code](../apps/api/src/app.ts) mounts these handlers separately from the REST controllers.

1. The client opens `/api/auth/oauth2/authorize`. The [OAuth router](../apps/api/src/auth/oauth/http/router.ts) saves the validated request and redirects your browser to `/connect`.
2. You review the permissions. If you approve, [OAuthConsent](../apps/api/src/auth/oauth/consent/consent.ts) calls `AuthService.confirmOwner`. It checks your password under the same login limits, takes your user ID, and closes the temporary web session.
3. The server records the approval as a grant. The browser returns an authorization code to the client's registered callback. The client exchanges the code and its proof key verifier at `/api/auth/oauth2/token`.
4. The client sends its access token to `/mcp`. [OAuthAccess](../apps/api/src/auth/oauth/access.ts) checks the token and the current grant. In granular mode, the owner's current tool selection determines which tools the client can use. Disconnecting the app removes its access.

The OAuth token cannot open the diary or call a guarded REST endpoint. The API key endpoint for MCP is `/v1/mcp`. A key restricted to MCP operations cannot be exchanged for a REST token.

## Where a new browser sign-in method fits

With an external sign-in provider, the roles reverse. Open Calorie Tracker becomes the client. For example, OpenID Connect lets a provider confirm the identity of the person signing in. The current app has no external login callback.

A new method needs to produce the same [WebSession](../apps/api/src/auth/web/web-provider.ts) as password login. The following design would keep existing pages and guards unchanged.

1. Add a separate start route and callback for the provider. Keep password login and `confirmOwner` available. The existing [Better Auth client](../apps/api/src/auth/web/better-auth/client.ts) has a placeholder base URL and exposes only selected server methods.
2. Use a configured OpenID Connect client with a registered callback and [authorization code flow with PKCE](https://www.rfc-editor.org/rfc/rfc9700.html#section-2.1.1). Bind the callback to the initiating browser. Reject invalid state, replayed codes, and [invalid identity tokens](https://openid.net/specs/openid-connect-core-1_0.html#IDTokenValidation).
3. Link the provider's [issuer and subject](https://openid.net/specs/openid-connect-core-1_0.html#ClaimStability) to the existing owner during an authenticated setup step. Reject unknown identities. [Registration](../apps/api/src/auth/web/better-auth/registration.ts) uses a placeholder email, so email cannot identify the owner.
4. Extend the provider to create a local session for that owner. Return its signed credential through the [session exchange](../apps/web/src/app/api/token-exchange.ts). That helper returns `204`, so a browser callback also needs a way back to the diary. Keep provider tokens out of the `access_token` cookie.
5. Verify that `GET /v1/session` reports `authenticated`, a protected request succeeds, and logout invalidates the credential. Check that failed callbacks leave the browser signed out.

To practice with the methods already available, [protect a water entry and add API key access](auth-tutorial.md).
