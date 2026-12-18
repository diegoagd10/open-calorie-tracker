---
name: formal-verify-login-lock
description: Review concurrent login, consent, provider and lockout changes.
---

# Login lock

LoginLock models one process and one IP/username pair. Five checks and eleven arrivals cover two full lock cycles plus the next admission. GuessLimit counts reservations across successful login or lock expiry resets, including checks still running. LockHolds forbids issuing a session during the 15-minute lock. NotShutOut requires admission when idle and unlocked. Exceptions reveal no guess and must release the slot.

ArriveWrong and ArriveRight map to synchronous reserveCheck before AuthService.signIn awaits the provider. RefuseLocked and RefuseFull return 423 and 429. WrongCounted and WrongLocks yield 401 and 423. RightConfirmed succeeds. CheckThrows exercises finally. LockRunsOut advances past lockedUntil. Counting after the await must fail both safety rules. Leaking a slot on error must fail admission.

Replay alternates consent and ordinary login on controlled and Better Auth providers. Consent releases its temporary session after reservation release. The native case controls signInUsername and checks credential and error mapping. The same-tick probe searches 20 microtasks after a wrong password. API tests exercise Argon2 and SQL. Proxy-derived IPs, multiple IPs or processes, restart persistence, token lifetime and resource limits remain outside this model.

Revisit any new sign-in path or await before reservation. Update EXPECTED for deliberate status changes and keep config and view limits synchronized with the implementation. Keep arrivals above twice the attempt limit.

Run `.claude/skills/formal-verify-login-lock/check.ts` at the root. Follow [diagnosis and confirmation](../../formal-verification/README.md) before refreshing hashes.
