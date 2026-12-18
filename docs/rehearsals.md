# Outside the local verifier

## Connectors

For authorized HTTPS testing follow the [operator procedure](../deploy/README.md) and the [Claude](connect-claude.md) or [ChatGPT](connect-chatgpt.md) setup. Use a private rehearsal host and two separate synthetic diaries, one converted and one new. Keep production off. Local diary checks, simulated metadata and SQLite grants cannot establish hosted client compatibility.

- Check external TLS, exact host, unauthenticated MCP challenge, both resource metadata paths, issuer and registered callback. Require S256, the MCP audience and correct issuer on return. Claude uses public CIMD with no client secret. ChatGPT signs private_key_jwt at exchange and refresh. Stop on registration fallback, unexpected callback, API key prompt or public distribution.
- Cancel first and confirm no code or grant. Check read-only breakfast against time zone, size and calories and refuse deletion. In append mode with logging unchecked require no write. Grant it explicitly and confirm one call creates one entry. Replay the UUID and compare entry ID and serving catalog. A second prompt cannot prove retry identity.
- Test a narrow granular grant and deny direct calls outside it. Confirm tool parity, offline renewal after expiry, reader rotation and restart. Disconnect and require access, refresh and writes to fail while another client keeps working. Reconnect for a final read. Return to off, remove approvals and test installation, reload and recheck.
- Record UTC, revision, plan, protocol, statuses, counts, reviewed safe images and pending checks. Separate network and approval delays. Exclude credentials, authorization URLs, headers, callback data and personal diaries.

## Security assumptions

Mount OAuth and MCP after trust proxy and before Nest body parsing. Restrict methods and paths. Build URLs from configured origins and profiles. Limits on requests and keys are per process. Keep body, query and limiter capacity checks in the OAuth HTTP tests. Reject mixed legacy and granular scope formats. Offline access permits renewal only. Keep consent on a clean /connect URL. Chromium can send an opaque Origin on native form submission with no-referrer. Same-origin preserves the exact Origin check alongside cookie and CSRF checks. Restrict form action to self. The decision page clears intent, forbids forms and continues via refresh and link without a referrer.

Returning to read retires write approvals and pending work. Leaving granular for read or append retires granular authority. Re-enabling writes requires fresh consent. Off hides endpoints but leaves owner controls. Revoke affected grants separately in emergencies.

## Recovery drills

The recovery scenario checks owner and session continuity. For physical loss use [deployment recovery](../deploy/README.md) and deploy/test-calorie-deploy. Never use a real owner, live tunnel or production database. Roll back images with current data and secrets. On isolated converted and fresh copies, back up consistently, change credentials, revoke a key and grant and add an entry. Preserve current database and journal. With ingress closed reconcile a separate restore, rotate secrets, retire restored sessions, JWTs and grants, and reprovision the reader. Keep an external hold if credentials, revocations or cutoff are uncertain. Check cutover time, account uniqueness, references, both logins, diary, retained key over REST and MCP, rejected old credentials and fresh approval. Return to off and disconnect. Record only aggregate outcomes and image digests.
