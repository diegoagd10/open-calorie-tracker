---
name: formal-verify-log-once
description: Review create retries, Add dialogs, reloads, deleted requests and delegated writes.
---

# Logging once

LogOnce explores one user and one intent across three presses or delegated arrivals. That permits a delayed original and competing retries. Replay uses two to exercise retry ordering against real Chromium and SQLite. Independent dialogs legitimately create distinct entries.

- PressAdd takes the stable useRequestId value through useSubmission. Arrive and Save map to insertOnce. Lost or late requests and replies map to sendRequest failures. AnswerArrives, Cancel and Reloads close the dialog and refresh useDailyLog. OneEntry limits rows. ShownStays protects the first saved values from late arrivals. ListIsTrue compares the list to rows at close. Later saves may require another reload.
- Delegate retains a resolved actor. Append checks the live grant, normalized serving key, serving size and food insert in one transaction. RemoveEntry and Disconnect exercise the tombstone and OAuthAccess. OneServing forbids extra catalog rows, NoResurrection protects the 30-day deletion window and RevocationHolds forbids a late write after disconnect.

Replay covers fresh and converted owners, session cleanup and expiring and perpetual grants with different proposed sizes. It bypasses Next routes, stubs navigation and omits page reload during Add, failed reload, simultaneous UI edits and legacy MCP dispatch. See [identity decisions](../../../docs/decisions.md).

Revisit every creation path or transaction change. Update KINDS and dialogState for UI changes. A fresh UUID per render should break replay. The controls in check.ts also challenge insertion per press, last-writer policies, skipped reload, repeated catalog writes, forgotten deletions and cached grant authority.

Run `.claude/skills/formal-verify-log-once/check.ts` at the root. Follow [diagnosis and confirmation](../../formal-verification/README.md) before refreshing hashes.
