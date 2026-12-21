---
name: verify
description: Check a change by really running the app the way a person would use it, with a production build, a headless browser and curl, and show the output. Use it after every change before saying it works, including in cloud sessions from a fresh clone with no screen.
---

# Verify a change by running the app

`scripts/check.sh` proves the code builds and the tests pass. This skill proves the app works for someone using it: the page loads in a browser, the API answers, and bad requests fail the way they should. Tests can pass while the page is broken. For example, the home page renders `Loading…` on the server and only shows the message after the browser fetches `/api/hello`, so only a browser sees the final page.

Read .agents/references/evidence.md before starting. Preserve any failing screenshots captured during implementation. For a standalone verification, report missing baseline evidence explicitly.

Run it from the repo root. Everything uses the production build on port 3100, so it doesn't clash with a `pnpm dev` you may already have on 3000. Don't use `pnpm dev` here, because `next dev` rewrites `AGENTS.md`.

## 1. Install and build

```sh
pnpm install --frozen-lockfile
pnpm build
```

## 2. Start the app

```sh
PORT=3100 node_modules/.bin/next start > /tmp/verify-server.log 2>&1 &
echo $! > /tmp/verify-server.pid
timeout 60 bash -c 'until curl -sf http://localhost:3100/api/hello > /dev/null; do sleep 1; done' \
  && echo "server is up" || { echo "server did not start"; cat /tmp/verify-server.log; }
```

Start `next` directly, not through `pnpm start`. Some pnpm installs, such as the one corepack provides, run the server as a child process, so the saved PID would be pnpm's and step 6 would leave the server running.

## 3. Find a headless browser

Use one that's already installed. If there's none, as in a fresh cloud machine, install Playwright's headless Chromium. That takes about a minute the first time.

```sh
BROWSER=$(command -v chromium || command -v chromium-browser || command -v google-chrome-stable || command -v google-chrome)
if [ -z "$BROWSER" ]; then
  pnpm dlx playwright@1.65.2 install chromium
  BROWSER=$(find ~/.cache/ms-playwright -path '*chrome-headless-shell-linux64/chrome-headless-shell' | sort | tail -1)
fi
echo "browser: $BROWSER"
```

## 4. Check what changed

Go through the part of the app your change touched, the way a person would use it. These are the checks for what exists today. Add the ones your change needs.

The home page shows the API's message after the browser runs the page's JavaScript:

```sh
"$BROWSER" --headless --disable-gpu --no-sandbox --virtual-time-budget=5000 \
  --dump-dom http://localhost:3100/ 2>/dev/null | grep -o '<h1>[^<]*</h1>'
```

Expect `<h1>Hello, world!</h1>`. If it says `Loading…` or `Could not reach the API`, the page is broken even when the tests pass.

Take a screenshot to show what the page looks like:

```sh
"$BROWSER" --headless --disable-gpu --no-sandbox --virtual-time-budget=5000 \
  --window-size=1280,800 --screenshot=/tmp/verify-home.png http://localhost:3100/ 2>/dev/null
```

The API answers with JSON:

```sh
curl -si http://localhost:3100/api/hello
```

Expect `200`, `content-type: application/json` and `{"message":"Hello, world!"}`.

## 5. Try something that should fail

Every run needs at least one request that should fail, to prove the app rejects it instead of silently accepting it. For what exists today:

```sh
curl -s -o /dev/null -w 'POST /api/hello -> %{http_code}\n' -X POST http://localhost:3100/api/hello
curl -s -o /dev/null -w 'GET /does-not-exist -> %{http_code}\n' http://localhost:3100/does-not-exist
```

Expect `405` and `404`. Then add the failure cases your change introduces, like invalid input or a missing field.

## 6. Stop the app

```sh
kill "$(cat /tmp/verify-server.pid)"
sleep 2
curl -s -o /dev/null http://localhost:3100/api/hello && echo "server still running" || echo "server stopped"
```

Expect `server stopped`.

## 7. Report

Deliver verification.html following .agents/references/html-report.md. Include screenshots for states and a continuous video for each multi-step user journey you verify.

Show the commands you ran and their real output: the `<h1>`, the curl status lines and responses, and the screenshot path. Show the output itself, not a summary of it. If a step didn't match what you expected, say so plainly and show the server log from `/tmp/verify-server.log`. If you couldn't run a step, for example because no browser could be installed, say which one and why. Don't report it as passed.

When a change adds a page, an API route or a user flow, update this skill with the checks for it, in the same PR.
