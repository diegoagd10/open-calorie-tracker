---
name: d-verify
description: Check a change by really running the app the way a person would use it, with a production build, its own SQLite database, a headless browser with a virtual passkey authenticator, screenshots and curl, and show the output. Use after product changes or to check the affected workflow for tooling changes.
---

# Verify a change by running the app

For multiple commands follow [composition](../../references/composition.md) first.

`scripts/check.sh` proves the code builds and the specs pass. This skill proves the change works for someone using it: you start the real app on its own database, go through what changed in a browser, look at screenshots, and try at least one thing that must fail.

What each feature must do lives in the specs in `e2e/`. This skill tells you how to run and drive the app, not what each page should show. Read the specs of the features you touched, and check that behavior.

Read .agents/references/evidence.md before starting. Preserve any failing screenshots captured during implementation. For a standalone verification, report missing baseline evidence explicitly.

For tooling or documentation only, exercise the affected workflow on valid and invalid examples, report the results using .agents/references/html-report.md and skip the application walkthrough. For mixed changes, capture each affected surface.

### Capture terminal behavior

Run the command in an isolated workspace. Record a terminal PNG or short GIF and a copyable transcript with inputs, stdout, stderr and exit status for success and rejection. Show any changed files. For advisory checks, also demonstrate a warning with a successful exit and a separate execution failure.

Run from the repo root in one shell. Use an available port per run and retry on a port conflict. Don't use `pnpm dev` here, because `next dev` rewrites `AGENTS.md`.

## 1. Install and build

```sh
pnpm install --frozen-lockfile
pnpm build
```

## 2. Start the app on its own database

Give each run an empty SQLite file, so earlier runs don't change what you see. The app creates the tables from `drizzle/` when it opens the database.

```sh
export VERIFY_DIR=$(mktemp -d)
export PORT=$(node -e "const server = require('node:net').createServer().listen(0, () => { console.log(server.address().port); server.close() })")
export BASE_URL="http://localhost:$PORT"
DATABASE_URL="file:$VERIFY_DIR/verify.sqlite" node_modules/.bin/next start > "$VERIFY_DIR/server.log" 2>&1 &
export SERVER_PID=$!
timeout 60 bash -c 'until curl -s -o /dev/null "$BASE_URL/"; do kill -0 "$SERVER_PID" || exit 1; sleep 1; done; kill -0 "$SERVER_PID"' \
  && echo "server is up" || { echo "server did not start"; cat "$VERIFY_DIR/server.log"; }
```

Start `next` directly, not through `pnpm start`. Some pnpm installs run the server as a child process, so the saved PID would be pnpm's and step 6 would leave the server running.

In a disposable checkout only, to test default configuration, leave `DATABASE_URL` out: the app then uses `data/sqlite.db`. Delete `data/` afterwards if it didn't exist before.

## 3. Find a headless browser

Use a Chromium that's already installed. If there's none, install Playwright's.

```sh
export CHROME_PATH=$(command -v chromium || command -v chromium-browser || command -v google-chrome-stable || command -v google-chrome)
if [ -z "$CHROME_PATH" ]; then
  pnpm exec playwright install chromium
  CHROME_PATH=$(node -e "console.log(require('@playwright/test').chromium.executablePath())")
fi
echo "browser: $CHROME_PATH"
```

## 4. Drive what changed

Write a short Playwright script for this change in `$VERIFY_DIR`, outside the repo, and run it with Node from the repo root. Load `@playwright/test` through `createRequire`, because a script in `$VERIFY_DIR` can't resolve the repo's packages by itself.

The app signs in only with passkeys. A headless browser has no authenticator, so add Chromium's virtual one through CDP before the page asks for a passkey. It creates passkeys and signs with them without any prompt. Keep the same page, or save the credential with `WebAuthn.getCredentials` and add it to another page with `WebAuthn.addCredential`, to sign in again later in the run.

```js
import { createRequire } from 'node:module'
import { join } from 'node:path'

const require = createRequire(join(process.cwd(), 'package.json'))
const { chromium } = require('@playwright/test')

const base = process.env.BASE_URL
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const context = await browser.newContext({ baseURL: base, viewport: { width: 1280, height: 800 } })
const page = await context.newPage()

const cdp = await context.newCDPSession(page)
await cdp.send('WebAuthn.enable')
await cdp.send('WebAuthn.addVirtualAuthenticator', {
  options: {
    protocol: 'ctap2',
    transport: 'internal',
    hasResidentKey: true,
    hasUserVerification: true,
    isUserVerified: true,
    automaticPresenceSimulation: true,
  },
})

const shot = async (name) => {
  await page.screenshot({ path: `${process.env.VERIFY_DIR}/${name}.png`, fullPage: true })
  console.log(`screenshot ${process.env.VERIFY_DIR}/${name}.png at ${page.url()}`)
}

await page.goto('/')
console.log('landed on', page.url())
await shot('start')

await browser.close()
```

Then add the steps your change needs, the way a person would take them: open the pages, click the buttons and links by their visible names, and after each step print the URL, the text that matters and the cookies or API answers that prove it worked. Take a screenshot at each state someone would see, and look at every one with the Read tool before you report: a page can pass its specs and still look broken.

```sh
node "$VERIFY_DIR/verify.mjs"
```

Use `curl -si` for the HTTP side, such as an API route with and without the session cookie you get from `context.cookies()`.

### Capture UI behavior

Use matching test data and viewport sizes for before and after screenshots. Include the visible outcome of a successful action and a relevant failure. Reload to check persisted changes. Record multi-step interactions continuously as a GIF or video and verify playback.

### Capture API exchanges

For an API change, run curl against a production build and a fresh test database. Capture the actual commands, HTTP status lines and bodies in a terminal screenshot or short GIF and a matching text transcript. Use a private temporary cookie file for the authenticated requests. Omit response headers containing secrets, disable tracing and never expose cookie values. Inspect every frame or screenshot before sharing.

Pair valid writes with reads. Try the same operations without a session, invalid payloads and wrong media types where supported. Use distinguishable values for rejected updates. Check each status and body and read back the stored data after rejection. Capture the initial and final state. Record the tested revision and distinguish observed curl output from E2E assertions. Include the image and transcript in the PR following [d-pr](../d-pr/SKILL.md).

## 5. Try something that must fail

Every run needs at least one case the app must reject, to prove it refuses instead of quietly accepting. Pick the ones that fit the change, for example:

- a page or API route opened without a session,
- a second browser context with a virtual authenticator but no passkey trying to sign in,
- a request with a tampered cookie or body,
- a method or path that doesn't exist.

Show that it failed the right way: the status code, the page it ended on, the error text, and that no session cookie was set.

## 6. Stop the app

```sh
kill "$SERVER_PID"
sleep 2
curl -s -o /dev/null "$BASE_URL/" && echo "server still running" || echo "server stopped"
```

Expect `server stopped`.

## 7. Report

Deliver verification.html following .agents/references/html-report.md. Include screenshots for states and a continuous GIF or video for each multi-step user journey you verify.

Show the commands you ran and their real output, not a summary of it, and attach or link the screenshots. Say which spec each check comes from. If a step didn't do what you expected, say so plainly and show `"$VERIFY_DIR/server.log"`. If you couldn't run a step, for example because no browser could be installed, say which one and why. Don't report it as passed.
