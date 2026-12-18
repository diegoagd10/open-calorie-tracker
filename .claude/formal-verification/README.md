# Formal verification

Run `.claude/formal-verification/check-all.ts` from the root without publishing. Each skill's executable `check.ts` runs just that model. Install workspace packages and Playwright Chromium. The TLA+ checks use Java 11+ or mise and verify the pinned TLC download. Tool errors require a rerun.

| Revisit when changing                                                        | Model and replay                                                  |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Date ranges, zone validation, selected-day timestamps or Node time zone data | [Day boundaries](../skills/formal-verify-day-boundaries/SKILL.md) |
| Add or cancel, reload, retry, entry storage, delegation or deletion          | [Log once](../skills/formal-verify-log-once/SKILL.md)             |
| Login, consent sign-in, sessions, throttling or provider failures            | [Login lock](../skills/formal-verify-login-lock/SKILL.md)         |
| Approval, revision, exchange, refresh, tool changes or revocation            | [OAuth](../skills/formal-verify-oauth/SKILL.md)                   |

## Decide what failed

1. Reproduce the shortest counterexample in the implementation. Compare the first divergent transition, including what can interleave at each await or transaction boundary. A faithful trace breaking a rule requires a code fix. An intentional change to states, ordering, inputs, observability or atomicity requires updating the model and replay. Split newly observable actions. A lost negative control invalidates the check. Preserve every invariant, meaningful bound and broken design.
2. Even with green replay, review the diff printed for changed hashes against the last confirmation. Check new paths outside coverage.json too. Add newly relevant files. A coverage mismatch alone says the content changed. A clean hash says nothing about new entry points or external assumptions.
3. Demonstrate a representative fault fails for the expected reason in a disposable checkout. Restore it and rerun. Only after reviewing implementation, model, replay and controls, run the affected skill's `check.ts --confirm` to refresh coverage.json. Commit the hashes with the reviewed change and rerun all checks. Never automate confirmation.
