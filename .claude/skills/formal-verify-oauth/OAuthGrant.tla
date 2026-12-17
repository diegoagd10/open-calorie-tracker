---- MODULE OAuthGrant ----
(* One owner and one client, two approvals, one refresh rotation per approval.
   grace is the short replay window after a rotation. ExpireGrace ends it.
   tools is the owner's grant: 1 as approved, 2 after a change, and 2 is a subset of 1.
   ceiling is the token family's own scope: 3 is the whole catalog, set once at the code
   exchange. Effective tools are Meet(ceiling, tools). replyTools is the set the issuer copied
   into a delayed reply. *)
EXTENDS Naturals

CONSTANTS Design, MaxApprovals
VARIABLES proposed, expected, code, redemptions, applied,
          active, revision, retired, rotated, reply, sentLate, grace,
          tools, replyTools, stale, ceiling

vars == <<proposed, expected, code, redemptions, applied,
          active, revision, retired, rotated, reply, sentLate, grace,
          tools, replyTools, stale, ceiling>>

Meet(a, b) == IF a = 3 THEN b ELSE IF b = 3 \/ a = b THEN a ELSE 2

Init ==
  /\ proposed = 0 /\ expected = 0 /\ code = "none" /\ redemptions = 0
  /\ applied = 0 /\ active = 0 /\ revision = 0 /\ retired = 0
  /\ rotated = FALSE /\ reply = 0 /\ sentLate = FALSE /\ grace = FALSE
  /\ tools = 1 /\ replyTools = 0 /\ stale = FALSE /\ ceiling = 0

Approve ==
  /\ proposed < MaxApprovals /\ code # "pending"
  /\ proposed' = proposed + 1 /\ expected' = revision
  /\ code' = "pending" /\ redemptions' = 0 /\ applied' = 0
  /\ UNCHANGED <<active, revision, retired, rotated, reply, sentLate, grace,
                 tools, replyTools, stale, ceiling>>

ExpireCode ==
  /\ code = "pending" /\ code' = "expired"
  /\ UNCHANGED <<proposed, expected, redemptions, applied, active,
                  revision, retired, rotated, reply, sentLate, grace,
                  tools, replyTools, stale, ceiling>>

(* The issuer accepted the request. Only the application can install this approval. *)
Exchange ==
  /\ code = "pending" /\ (expected = revision \/ Design = "IgnoreRevision")
  /\ active' = proposed /\ applied' = revision + 1 /\ revision' = revision + 1
  /\ code' = "used" /\ redemptions' = redemptions + 1
  /\ retired' = IF active = 0 THEN retired ELSE active
  /\ rotated' = FALSE /\ grace' = FALSE
  /\ reply' = IF reply = 0 THEN proposed ELSE reply
  /\ tools' = 1 /\ ceiling' = 3
  /\ replyTools' = IF reply = 0 THEN 1 ELSE replyTools
  /\ UNCHANGED <<proposed,expected,sentLate,stale>>

RejectCode ==
  /\ code = "expired" \/ (code = "pending" /\ expected # revision)
  /\ UNCHANGED vars

RepeatCode ==
  /\ code = "used" /\ redemptions = 1
  /\ redemptions' = IF Design = "ReplayCode" THEN redemptions + 1 ELSE redemptions
  /\ IF active = proposed THEN
       /\ retired' = active /\ active' = 0 /\ revision' = revision + 1
     ELSE UNCHANGED <<active, revision, retired>>
  /\ UNCHANGED <<proposed, expected, code, applied, rotated, reply, sentLate, grace,
                 tools, replyTools, stale, ceiling>>

Rotate ==
  /\ active # 0 /\ ~rotated /\ reply = 0
  /\ reply' = active /\ rotated' = TRUE /\ grace' = TRUE
  /\ replyTools' = ceiling
  /\ UNCHANGED <<proposed, expected, code, redemptions, applied, active, revision, retired,
                 sentLate, tools, stale, ceiling>>

(* The owner turns tools on or off. Only the grant changes: issued tokens keep their scope. *)
Change ==
  /\ active # 0 /\ tools' = 3 - tools
  /\ ceiling' = IF Design = "RewriteTokens" THEN tools' ELSE ceiling
  /\ UNCHANGED <<proposed, expected, code, redemptions, applied, active, revision, retired,
                 rotated, reply, sentLate, grace, replyTools, stale>>

Close ==
  /\ active # 0 /\ retired' = active
  /\ UNCHANGED <<proposed, expected, code, redemptions, applied, rotated, reply, sentLate, grace,
                 tools, replyTools, stale, ceiling>>

Disconnect ==
  /\ Close /\ active' = 0 /\ revision' = revision + 1

ExpireGrace ==
  /\ grace /\ grace' = FALSE
  /\ UNCHANGED <<proposed, expected, code, redemptions, applied, active,
                  revision, retired, rotated, reply, sentLate, tools, replyTools, stale,
                  ceiling>>

(* Inside the window a repeated refresh is the stored reply and the grant stays, also after a
   Change, because the issuer compares the old token's unchanged scope. Outside it, reuse
   retires the grant. *)
RepeatRefresh ==
  /\ rotated /\ active # 0
  /\ IF grace THEN UNCHANGED vars
     ELSE /\ Close
          /\ IF Design = "KeepReusedFamily" THEN UNCHANGED <<active, revision>>
             ELSE active' = 0 /\ revision' = revision + 1

(* A reply for the current grant carries the effective tools at delivery: the token's scope
   met with the grant as it is then, even when the owner changed it after the issuer copied
   the old one. *)
Deliver ==
  /\ reply # 0
  /\ LET current == reply = active
         changed == current /\ replyTools # Meet(ceiling, tools)
         delivered == current \/ Design = "SkipRecheck"
     IN /\ sentLate' = (sentLate \/ (delivered /\ ~current))
        /\ IF changed /\ Design = "RejectChangedTools"
           THEN /\ retired' = active /\ active' = 0 /\ revision' = revision + 1
                /\ stale' = TRUE
           ELSE /\ stale' = (stale \/ (changed /\ Design = "KeepIssuedTools"))
                /\ UNCHANGED <<active, revision, retired>>
  /\ reply' = 0 /\ replyTools' = 0
  /\ UNCHANGED <<proposed, expected, code, redemptions, applied, rotated, grace, tools, ceiling>>

Restart ==
  /\ retired # 0 /\ UNCHANGED vars

Done ==
  /\ proposed = MaxApprovals /\ active = 0 /\ reply = 0 /\ UNCHANGED vars

Next ==
  \/ Approve \/ ExpireCode \/ Exchange \/ RejectCode \/ RepeatCode
  \/ Rotate \/ Change \/ ExpireGrace \/ Disconnect \/ RepeatRefresh \/ Deliver \/ Restart \/ Done

Spec == Init /\ [][Next]_vars

CodeOnce == redemptions <= 1
RevisionMatches == redemptions = 0 \/ applied = expected + 1
RetiredStaysOut == active = 0 \/ active > retired
NoLateDelivery == ~sentLate
ToolsFollowGrant == ~stale /\ (active = 0 \/ ceiling = 3)
====
