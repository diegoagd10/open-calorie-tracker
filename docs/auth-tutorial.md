# Protect a page and its API with AuthModule

Build a page that shows the amount of water you logged. Start with a route that only accepts a web session. Then let a script read the same amount with an API key. You will see the same request change from `403` to `200` after you add one permission.

Read [Using AuthModule in a feature](auth.md) for the sign-in contract. You can complete this exercise with the existing login method.

## 1. Create a water entry

Use a fresh, disposable checkout. The exercise creates a key with all REST permissions. Keep the development credentials and the database local.

1. Follow [Development](../README.md#development) through the seed step. Keep the example username and password.
2. Run `pnpm dev:api` and `pnpm dev:web` in separate terminals.
3. Open a third terminal with Bash, curl, and jq. Run the commands below in that shell throughout the exercise.

```bash
api=http://localhost:3001/v1
web=http://localhost:3000
owner=$(curl -fsS "$api/login" --json '{"username":"demo","password":"demo-password"}' | jq -er .accessToken)
auth="Authorization: Bearer $owner"
curl -fsS "$api/session" -H "$auth" | jq
id=$(curl -fsS "$api/water-entries" -H "$auth" --json '{"amount":8}' | jq -er .id)
curl -fsS "$api/water-entries/$id" -H "$auth" | jq
```

Expect `{"state":"authenticated"}` first. Then look for an entry with an `id`, a `loggedAt` timestamp, and `"amount": 8`. The shell holds a web session. Your browser is still signed out.

## 2. Protect the Nest endpoint

Create `apps/api/src/water-entries/water-amount.controller.ts`.

```ts
import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common'
import { AccessTokenGuard, UserId } from '../auth/access-token.guard.js'
import { WaterEntriesService } from './water-entries.service.js'

@Controller('v1/water-amount')
@UseGuards(AccessTokenGuard)
export class WaterAmountController {
  constructor(private readonly water: WaterEntriesService) {}

  @Get(':id')
  async amount(@UserId() userId: number, @Param('id', ParseIntPipe) id: number) {
    const entry = await this.water.find(userId, id)
    return { amount: entry.amount }
  }
}
```

In [water-entries.module.ts](../apps/api/src/water-entries/water-entries.module.ts), import `WaterAmountController` from `./water-amount.controller.js`. Change the controller list to `controllers: [WaterEntriesController, WaterAmountController]`. The module already imports `AuthModule`. In a new feature module, import `AuthModule` from `../auth/auth.module.js` and include it in the `imports` array.

Wait for Nest to restart. Call the API directly so the page cannot hide a missing guard.

```bash
url="$api/water-amount/$id"
curl -i "$url"
curl -i "$url" -H "$auth"
curl -i "$api/water-amount/0" -H "$auth"
```

Expect `401`, then `200` with `{"amount":8}`, then `404`. The guard supplies the caller's ID. [WaterEntriesService.find](../apps/api/src/water-entries/water-entries.service.ts) checks both IDs, so another owner's entry also returns `404`.

## 3. Forward the browser session

Append this function to [the water client](../apps/web/src/clients/water-entries.ts). The file already imports `send` and `bearer`.

```ts
export const waterAmount = (id: string, token: string) =>
  send('GET', `/v1/water-amount/${encodeURIComponent(id)}`, { headers: bearer(token) })
```

Create `apps/web/src/app/api/water-amount/[id]/route.ts`.

```ts
import { waterAmount } from '@/clients/water-entries'
import { relayWithSession } from '../../relay'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return relayWithSession((token) => waterAmount(id, token))
}
```

Call the Next.js handler without a cookie.

```bash
curl -i "$web/api/water-amount/$id"
```

Expect `401`. The [page proxy](../apps/web/src/proxy.ts) skips `/api/`. [relayWithSession](../apps/web/src/app/api/relay.ts) reads the cookie on the server and forwards the credential to Nest for validation.

## 4. Read the amount on a private page

Create `apps/web/src/app/water-amount/[id]/page.tsx`.

```tsx
'use client'

import { useParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { sendRequest } from '@/components/requests'

export default function WaterAmountPage() {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <WaterAmount />
    </Suspense>
  )
}

function WaterAmount() {
  const { id } = useParams<{ id: string }>()
  const [result, setResult] = useState('')

  async function load() {
    const { response } = await sendRequest('GET', `/api/water-amount/${encodeURIComponent(id)}`)
    setResult(response ? await response.text() : 'Entry unavailable')
  }

  return (
    <main>
      <button onClick={load}>Show amount</button>
      <output>{result}</output>
    </main>
  )
}
```

Print the page URL.

```bash
echo "$web/water-amount/$id"
```

1. Open the URL in a private window. Expect a redirect to `/login`.
2. Log in with `demo` and `demo-password`. The app opens the diary.
3. Open the printed URL again. Select **Show amount**. Expect `{"amount":8}`.
4. Log out in another tab of the same window. Select **Show amount** again. Expect the login page.

The last check exercises the API after the page has loaded. [sendRequest](../apps/web/src/components/requests.ts) redirects on `401`.

## 5. Allow a second authentication method for the API

The page is complete. For this step, let a script read the same amount without signing in as a browser user. Create a full development key. Exchange the key for a short-lived REST token.

```bash
key=$(curl -fsS "$api/settings/api-keys" -H "$auth" --json '{"name":"Water lesson","expiresIn":"30d"}')
token=$(jq -c '{apiKey:.key}' <<<"$key" | curl -fsS "$api/token" --json @- | jq -er .accessToken)
curl -fsS "$api/session" -H "Authorization: Bearer $token" | jq
curl -i "$url" -H "Authorization: Bearer $token"
```

Expect `anonymous` from the session check and `403` from the water endpoint. A REST token does not sign you into the website. Nest recognizes the token, but the new controller has no scope. A scope names a permission that the token must include.

Add `RequiresScope` to the import from `../auth/access-token.guard.js`. Put this decorator immediately below `@Get(':id')` in `WaterAmountController`.

```ts
@RequiresScope('water-entries:read')
```

Wait for Nest to restart. Repeat the checks before the token expires.

```bash
curl -i "$url" -H "Authorization: Bearer $token"
curl -i "$url" -H "$auth"
curl -i "$url"
```

Expect `200` with the same amount for both credentials. The request without a credential still returns `401`. If the token expires, repeat only the `token=` command.

## 6. Remove the development key

```bash
curl -i -X DELETE "$api/settings/api-keys/$(jq -er .id <<<"$key")" -H "$auth"
curl -i -X POST "$api/logout" -H "$auth"
curl -i "$url" -H "$auth"
unset key token auth owner
```

Expect two `204` responses and a `401`. Deleting the key prevents another exchange. An issued REST token can still work until it expires. Stop both servers.

For a feature you plan to ship, copy the ownership tests in [water entries](../apps/api/test/water-entries.e2e-spec.ts), the scope tests in [API tokens](../apps/api/test/api-tokens.e2e-spec.ts), and the navigation tests in [web sessions](../apps/web/test/logout.e2e-spec.ts).

Discard the disposable checkout when you finish the exercise.
