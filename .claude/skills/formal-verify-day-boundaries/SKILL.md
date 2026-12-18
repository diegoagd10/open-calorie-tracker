---
name: formal-verify-day-boundaries
description: Review calendar, time zone, Node data or selected-day changes.
---

# Day boundaries

The Food Log needs adjacent half-open ranges even when midnight never occurs. `dayRange` must find the first instant on or after a date (FirstMoment), tile adjacent days (DaysTile), include each instant on its local day (OwnDay), and accept the schema's legacy zone names on an ordinary day (EveryZone). `loggedAtOnDay` must land inside the selected day (LogsOnItsDay). Compare DailyLogService log and summaries around every 2026 transition.

The check executes real functions using Intl for local dates and Temporal to find transitions. It covers every day of 2026 and both sides of 1970–2037 transitions across Node's supported zones. It probes half-hours within 25 hours and the preceding millisecond to expose boundary errors. Selected-day placement tries 48 wall times and skips nonexistent dates such as Samoa's 2011-12-30. OwnDay and LogsOnItsDay start in 2011 because earlier backward changes across midnight split some dates into two disjoint intervals.

For failures seed the reported instant and zone in daily-log e2e. Recheck Node data, new conversion paths and skipped dates. Browser data drift, live zone changes and the today hooks are outside this search. FirstMoment checks the instant before each midnight rollback to catch a second midnight. Negative controls must reject that later boundary, a guessed offset, fixed 24 hours and Temporal-only zone handling.

Run `.claude/skills/formal-verify-day-boundaries/check.ts` at the root. Follow [diagnosis and confirmation](../../formal-verification/README.md) before refreshing hashes.
