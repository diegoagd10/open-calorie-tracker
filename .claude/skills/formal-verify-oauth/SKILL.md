---
name: formal-verify-oauth
description: Check OAuth approval, exchange, renewal, disconnection and late replies against SQLite and Better Auth.
---

# OAuth grant lifecycle

Run `.claude/skills/formal-verify-oauth/check.ts` from the repository root after installing dependencies. The shared runner needs Java 11 or later or mise, and checks the pinned TLC download. It returns 0 on success, 1 for a failed check and 2 for a tool error. The full `.claude/formal-verification/check-all.ts` also discovers this skill.

| Rule             | Required behavior                                                                                            | Mutation that must fail                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| CodeOnce         | A single authorization code cannot activate twice.                                                           | ReplayCode                                         |
| RevisionMatches  | Activation must compare the owner and client revision with the one stored at approval.                       | IgnoreRevision                                     |
| RetiredStaysOut  | Disconnect, replacement and reuse of a rotated refresh token exclude the retired grant.                      | KeepReusedFamily                                   |
| NoLateDelivery   | A response waiting for a final check must be discarded after revocation or replacement.                      | SkipRecheck                                        |
| ToolsFollowGrant | A reply carries the token's scope met with the grant at delivery, and a change never rewrites issued tokens. | KeepIssuedTools, RejectChangedTools, RewriteTokens |

## Bound and mapping

The model considers one owner and one client, two approvals and one rotation per approval. A single reply may be delayed. A second approval can be exchanged during that delay. The file database survives a restart. The model tracks subjects by approval sequence, without credentials.

- **Approve** uses OCT consent and stores the expected revision. **ExpireCode** advances a pending approval to its deadline in the fixture. **RejectCode** and **RepeatCode** present an expired, stale or spent code.
- **Exchange** redeems an S256 code with the private issuer. The SQLite write advances the revision only when it matches. **Rotate** asks for a fresh pair and opens a short replay window. **RepeatRefresh** submits the original token again. Inside that window the issuer returns the stored pair and the grant stays. **ExpireGrace** ends the window; a later **RepeatRefresh** retires the grant.
- **Change** turns tools on or off in Settings (`OAuthAccess.change`). Only the grant changes. The code exchange gives the token family the whole catalog as its scope, so a token's effective tools are its scope met with the grant. A later **RepeatRefresh** inside the window returns the same pair with the current effective scope. **Deliver** then reports the effective scope and checks the new pair's permissions against it.
- **Disconnect** uses the authenticated owner and grant ID. **Restart** reopens the same database. If a reply is in flight, the original request stays alive until its answer is checked.
- **Deliver** releases a paused introspection result. The caller must check current authorization between receiving that result and returning tokens. Every state compares the pending reply, active grant, approval count, revision, granted tools and the live tokens' scope.

The replay uses the Claude client profile and local metadata fixtures. The API tests cover ChatGPT signatures, both clients, scope and audience checks, concurrent renewals, interrupted cleanup and cross-client revocation. Read-mode startup closes higher grants through the same disconnect transition. The mode tests cover removal of pending write approvals and signed requests across a restart. This model excludes public HTTP routing, client networks, and multiple application instances.

## Diagnose and update

1. Inspect the model and trace. Render a copy of `OAuthGrant.tla` with `OAuthGrant.cfg` and `view.ts` using pstack statechart outside the repository.
2. If the model breaks a rule, reproduce the failing actions on the implementation. If the replay diverges, compare the first failing action with the live SQLite state. Correct the code or the stale model while preserving the rules and bounds. A missing mutation failure means the verifier needs repair.
3. If covered files changed, review the diff from their last confirmation. Run from the repository root.

   ```bash
   skill=.claude/skills/formal-verify-oauth
   sync=$(git log -1 --format=%H -- "$skill/coverage.json")
   jq -r 'keys[]' "$skill/coverage.json" | xargs git diff "$sync" --
   ```

4. Add newly relevant files to coverage. Confirm that a temporary implementation fault, such as omitting the revision advance, fails replay. Restore that change before running `check.ts --confirm`. Commit the refreshed hashes with the reviewed changes.
