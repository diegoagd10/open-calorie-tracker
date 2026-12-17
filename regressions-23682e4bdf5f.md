# OAuth regression checks for PR #129

The same seven cases ran on [`f43ae55`](https://github.com/diegoagd10/open-calorie-tracker/commit/f43ae55b4a3c28e98497586167acd6b0b9edb001) and [`23682e4`](https://github.com/diegoagd10/open-calorie-tracker/commit/23682e4bdf5f4592821059d2964223c7e425858a). The first commit includes the tests and the original application code. The second includes the fixes. The test filter selects seven cases. The full API suite runs separately with coverage.

Run this command from the repository root on each commit after installing dependencies and building the shared package.

```bash
pnpm --filter api exec vp test run test/delegated-mcp.e2e-spec.ts test/oauth-tokens.e2e-spec.ts -t 'Never grant|refresh retry|spent refresh grant|refresh mismatch' --reporter=verbose
```

## Before the fix on [`f43ae55`](https://github.com/diegoagd10/open-calorie-tracker/commit/f43ae55b4a3c28e98497586167acd6b0b9edb001)

```text
 × test/delegated-mcp.e2e-spec.ts > allows log_food with a Never grant until Grok Bot disconnects 202ms
   → expected undefined to match object { type: 'food', name: 'Toast', …(3) }
 × test/delegated-mcp.e2e-spec.ts > allows log_water with a Never grant until Grok Bot disconnects 83ms
   → expected undefined to match object { type: 'water', amount: 8 }
 × test/oauth-tokens.e2e-spec.ts > private OAuth grant service > allows a refresh retry for 30 full seconds without extending the deadline 221ms
   → expected 400 to be 200 // Object.is equality
 × test/oauth-tokens.e2e-spec.ts > private OAuth grant service > keeps a refresh retry valid after a temporary reader failure 97ms
   → expected 400 to be 200 // Object.is equality
 × test/oauth-tokens.e2e-spec.ts > private OAuth grant service > closes a spent refresh grant on invalid scope only after grace 88ms
   → expected { kind: 'oauth', userId: 1, …(3) } to be null
 ✓ test/oauth-tokens.e2e-spec.ts > private OAuth grant service > matches the issuer when a refresh mismatch request crosses the deadline 81ms
 × test/oauth-tokens.e2e-spec.ts > private OAuth grant service > matches the issuer when a refresh mismatch response crosses the deadline 79ms
   → expected null to deeply equal { kind: 'oauth', userId: 1, …(3) }
      Tests  6 failed | 1 passed | 24 skipped (31)
```

## After the fix on [`23682e4`](https://github.com/diegoagd10/open-calorie-tracker/commit/23682e4bdf5f4592821059d2964223c7e425858a)

```text
 ✓ test/delegated-mcp.e2e-spec.ts > allows log_food with a Never grant until Grok Bot disconnects 235ms
 ✓ test/oauth-tokens.e2e-spec.ts > private OAuth grant service > allows a refresh retry for 30 full seconds without extending the deadline 227ms
 ✓ test/delegated-mcp.e2e-spec.ts > allows log_water with a Never grant until Grok Bot disconnects 108ms
 ✓ test/oauth-tokens.e2e-spec.ts > private OAuth grant service > keeps a refresh retry valid after a temporary reader failure 96ms
 ✓ test/oauth-tokens.e2e-spec.ts > private OAuth grant service > closes a spent refresh grant on invalid scope only after grace 91ms
 ✓ test/oauth-tokens.e2e-spec.ts > private OAuth grant service > matches the issuer when a refresh mismatch request crosses the deadline 82ms
 ✓ test/oauth-tokens.e2e-spec.ts > private OAuth grant service > matches the issuer when a refresh mismatch response crosses the deadline 81ms
      Tests  7 passed | 24 skipped (31)
```

## What changed for a connected client

These local probes used synthetic accounts and the Grok Bot client. The write probes submitted consent with **Never**, exchanged the code, and called `tools/list` and `tools/call` on `POST /mcp`. The regression tests also read back the saved entries through `GET /v1/daily-log` and checked revocation.

For the refresh probes, `alive` means the newly issued access token still works. The clock is fixed for the boundary checks. A deliberate reader outage lasts one request. A mismatch should preserve the connection when the issuer processes the request inside the window, even if its response arrives late. It should retire the connection after the deadline.

### Before

```text
outage { failure: 503, retry: 400, alive: false }
29.3s { duration: 29150, again: 400, alive: false }
invalid scope { late: 400, body: { error: 'invalid_scope' }, alive: true }
mismatch ending after grace { again: 400, alive: false }
never no expiry log_food listed=true Something went wrong. Please try again later.
never no expiry log_water listed=true Insufficient scope
```

### After

```text
outage { failure: 503, retry: 200, alive: true }
29.3s { duration: 30000, again: 200, alive: true }
invalid scope { late: 400, body: { error: 'invalid_scope' }, alive: false }
mismatch ending after grace { again: 400, alive: true }
never no expiry log_food listed=true saved
never no expiry log_water listed=true saved
```

## Formal replay

The logging check runs the same delegated traces twice, first for a dated grant and then for **Never**. It checks entries, serving sizes, retries, deletion, and disconnection against SQLite.

```bash
.claude/skills/formal-verify-log-once/check.ts
```

### Before

```text
FAIL  The replay on the Food Log and the API failed
Replayed 32 steps of delegated food logging on the API and SQLite (30d)
ForbiddenException: Forbidden
```

### After

```text
PASS  Replayed 32 steps of delegated food logging on the API and SQLite (30d). Replayed 32 steps of delegated food logging on the API and SQLite (never). Replayed 54 steps of adding food on the Food Log and the API (fresh). Replayed 54 steps of adding food on the Food Log and the API (converted). Replayed 54 steps of adding water on the Food Log and the API (fresh). Replayed 54 steps of adding water on the Food Log and the API (converted)
Logging once is verified.
All 4 formal verifications pass.
```

## Full API and shared test suites

```bash
pnpm test:cov
```

```text
      Tests  292 passed (292)
Statements   : 95.48% ( 127/133 )
      Tests  1095 passed (1095)
Statements   : 95.69% ( 2135/2231 )
```
