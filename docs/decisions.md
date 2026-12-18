# Decisions for review

## Food entries and rounding

A food entry is one food logged for a day. Nutrients are label values besides calories. Keep their units and default goals in packages/shared/src/nutrients.ts. A serving size names the label basis, such as one cup. Quantity counts servings eaten. Whole quantities (ADR 0001) excluded half a cup. Decimal quantities (0003) also allow API clients to send 2.62 even though the dialog steps by halves. Keep the fraction when stepping.

Store one per-serving value for calories and each nutrient (0004). The entry total is `totalOf(value, quantity)`, rounded once to hundredths. Both 12.01 and 12.02 at half a serving display 6.01. Dividing that total cannot recover the original. Two stored values could disagree. Edit, seeds and the single-entry GET use label values. Daily totals and summaries sum rounded entries so the visible rows reconcile. Migration 0008 preserved visible totals but cannot restore precision already lost.

Use these terms in code, tests, issues and contracts. Review context-dependent homonyms manually. A unit measures a nutrient, amount describes water, and attempt describes login. Avoid using them for serving size, quantity and request id respectively. UI language can say “More servings”. Update this vocabulary and [lint](../lint/glossary.ts) when introducing terms. Flag conflicts with existing decisions explicitly.

## One request id per intent (ADR 0002)

Two identical glasses seconds apart can both be intentional. Timing, payload equality and disabling Add cannot distinguish them from a lost reply. Generate one UUID per Add dialog and keep it through retries. Scope it by user and entry type. The first arrival wins even if a corrected request follows. Show saved values and edit separately. A last-press counter allowed late writes to change a displayed result. Enforce identity in storage because REST and MCP share services but have different transports. Legacy calls without ids create independently. Delegated food logging requires an id. Weight instead upserts by user and day.

Keep insertOnce and removeEntry paired with schema uniqueness and the insert trigger. Delete and tombstone atomically. SQLite measures 30 days from deletion, independent of logged date. Retain only the scoped key and expiry so delayed retries cannot restore data. Stop on HTTP 410 or its tool error. New intent needs a new id. After expiry reuse can create again. Earlier unprotected deletes lack keys. Removal purges expired keys and account deletion drops its keys. Revisit [log once](../.claude/skills/formal-verify-log-once/SKILL.md) for new writers.

## API changes

Follow [water entries](../apps/api/src/water-entries). Keep persistence and atomic writes in services with Drizzle. Avoid repository, mapper and domain error layers. Use remove for deletion and disconnect for grants. Validate external data at the boundary. Services signal request failures with Nest HTTP exceptions. Let Nest handle unexpected errors centrally so Logger sees one failure and clients receive no details. Health translates database unavailability to 503. Protocol adapters have separate error contracts.

Use pnpm lint or pnpm check. Both check for suppressed boundary rules separately because inline directives can disable multiple lint rules at once. Lint checks bindings and common violations. Nest skips pipes on Headers and HostParam. Use a custom parameter decorator with validation for those values. Review dynamic aliases, raw request forwarding, custom extractors, schema suitability, HTTP status, storage ownership and indirect exceptions. Add feature end-to-end cases plus an asserted request to the [HTTP contract](../apps/api/test/http-contract.e2e-spec.ts). Map mutations to a separate read of the affected resource in [effects](../apps/api/test/http-contract.ts). Check the changed fields, identity and owner. Express route inventory covers Nest handlers. The middleware audit records successful requests through discovery, consent, token exchange, delegated use and revocation. It compares successful requests with the OAuth method map plus delegated POST /mcp. Review additional middleware registrations separately because Express cannot enumerate paths hidden inside app.use. Check new middleware and transport side effects in separate HTTP tests. For Next changes consult the installed version's docs under apps/web/node_modules/next/dist/docs.

## Issue work

Use GitHub Issues for requests. External PRs are outside issue triage. Use needs-triage for evaluation, needs-info for the reporter, ready-for-agent for fully specified work, ready-for-human for human implementation and wontfix for declined work. For wayfinding use the wayfinder:map issue, typed sub-issues and native blocking dependencies (database IDs). Fall back to parent task lists, Part of and Blocked by links. Claim the first unassigned open child in map order with all blockers closed. After resolution link the answer from the map.
