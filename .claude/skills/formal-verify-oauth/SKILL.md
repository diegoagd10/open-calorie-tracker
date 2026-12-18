---
name: formal-verify-oauth
description: Review consent, exchange, refresh, delayed delivery, tool changes and disconnection.
---

# OAuth grant lifecycle

OAuthGrant uses one owner and client, two approvals, one rotation each and one delayed reply. This allows a replacement to race an earlier exchange and reuse of a rotated credential. Subjects identify approvals without retaining secrets.

- Approve stores an expected revision. ExpireCode, RejectCode and RepeatCode test expired, stale and spent codes. Exchange uses S256 and conditional SQLite activation. CodeOnce and RevisionMatches must reject code replay and ignoring the revision.
- Rotate issues a pair. RepeatRefresh within grace reuses the pair with current permissions. ExpireGrace then reuse must retire the family. Disconnect and replacement also retire grants. RetiredStaysOut rejects keeping a reused family.
- Change maps to OAuthAccess.change. The grant determines access while issued scopes remain intact. ToolsFollowGrant rejects retaining stale permissions, rejecting legitimate changes or rewriting issued tokens. Refresh ignores requested client scope.
- Restart reopens the file database while an in-flight request can survive. Deliver releases paused introspection immediately or after a disconnect, tool change, replacement exchange or repeated refresh. A pre-restart service must see post-restart writes. NoLateDelivery requires checking authority again before returning tokens, even after a successful issuer response.

Compare the first divergent reply with live grants, revisions, approval count, tools and token scopes. Removing the revision advance must fail replay. Revisit delivery boundaries, new grant states and mode transitions. The Claude fixture uses local metadata. HTTP tests cover routing, ChatGPT signatures, audience, clients, concurrency and downgrade cleanup. Hosted networks and multiple instances remain outside replay.

Run `.claude/skills/formal-verify-oauth/check.ts` at the root. Follow [diagnosis and confirmation](../../formal-verification/README.md) before refreshing hashes.
