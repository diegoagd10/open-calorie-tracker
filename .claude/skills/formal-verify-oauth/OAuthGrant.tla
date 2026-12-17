---- MODULE OAuthGrant ----
(* One owner and one client, two approvals, one refresh rotation per approval.
   grace is the short replay window after a rotation. ExpireGrace ends it. *)
EXTENDS Naturals

CONSTANTS Design, MaxApprovals
VARIABLES proposed, expected, code, redemptions, applied,
          active, revision, retired, rotated, reply, sentLate, grace

vars == <<proposed, expected, code, redemptions, applied,
          active, revision, retired, rotated, reply, sentLate, grace>>

Init ==
  /\ proposed = 0 /\ expected = 0 /\ code = "none" /\ redemptions = 0
  /\ applied = 0 /\ active = 0 /\ revision = 0 /\ retired = 0
  /\ rotated = FALSE /\ reply = 0 /\ sentLate = FALSE /\ grace = FALSE

Approve ==
  /\ proposed < MaxApprovals /\ code # "pending"
  /\ proposed' = proposed + 1 /\ expected' = revision
  /\ code' = "pending" /\ redemptions' = 0 /\ applied' = 0
  /\ UNCHANGED <<active, revision, retired, rotated, reply, sentLate, grace>>

ExpireCode ==
  /\ code = "pending" /\ code' = "expired"
  /\ UNCHANGED <<proposed, expected, redemptions, applied, active,
                  revision, retired, rotated, reply, sentLate, grace>>

(* The issuer accepted the request. Only the application can install this approval. *)
Exchange ==
  /\ code = "pending" /\ (expected = revision \/ Design = "IgnoreRevision")
  /\ active' = proposed /\ applied' = revision + 1 /\ revision' = revision + 1
  /\ code' = "used" /\ redemptions' = redemptions + 1
  /\ retired' = IF active = 0 THEN retired ELSE active
  /\ rotated' = FALSE /\ grace' = FALSE
  /\ reply' = IF reply = 0 THEN proposed ELSE reply
  /\ UNCHANGED <<proposed,expected,sentLate>>

RejectCode ==
  /\ code = "expired" \/ (code = "pending" /\ expected # revision)
  /\ UNCHANGED vars

RepeatCode ==
  /\ code = "used" /\ redemptions = 1
  /\ redemptions' = IF Design = "ReplayCode" THEN redemptions + 1 ELSE redemptions
  /\ IF active = proposed THEN
       /\ retired' = active /\ active' = 0 /\ revision' = revision + 1
     ELSE UNCHANGED <<active, revision, retired>>
  /\ UNCHANGED <<proposed, expected, code, applied, rotated, reply, sentLate, grace>>

Rotate ==
  /\ active # 0 /\ ~rotated /\ reply = 0
  /\ reply' = active /\ rotated' = TRUE /\ grace' = TRUE
  /\ UNCHANGED <<proposed, expected, code, redemptions, applied, active, revision, retired, sentLate>>

Close ==
  /\ active # 0 /\ retired' = active
  /\ UNCHANGED <<proposed, expected, code, redemptions, applied, rotated, reply, sentLate, grace>>

Disconnect ==
  /\ Close /\ active' = 0 /\ revision' = revision + 1

ExpireGrace ==
  /\ grace /\ grace' = FALSE
  /\ UNCHANGED <<proposed, expected, code, redemptions, applied, active,
                  revision, retired, rotated, reply, sentLate>>

(* Inside the window a repeated refresh is the stored reply and the grant stays.
   Outside it, reuse retires the grant. *)
RepeatRefresh ==
  /\ rotated /\ active # 0
  /\ IF grace THEN UNCHANGED vars
     ELSE /\ Close
          /\ IF Design = "KeepReusedFamily" THEN UNCHANGED <<active, revision>>
             ELSE active' = 0 /\ revision' = revision + 1

Deliver ==
  /\ reply # 0
  /\ LET delivered == reply = active \/ Design = "SkipRecheck"
     IN sentLate' = (sentLate \/ (delivered /\ reply # active))
  /\ reply' = 0
  /\ UNCHANGED <<proposed, expected, code, redemptions, applied, active, revision, retired, rotated, grace>>

Restart ==
  /\ retired # 0 /\ UNCHANGED vars

Done ==
  /\ proposed = MaxApprovals /\ active = 0 /\ reply = 0 /\ UNCHANGED vars

Next ==
  \/ Approve \/ ExpireCode \/ Exchange \/ RejectCode \/ RepeatCode
  \/ Rotate \/ ExpireGrace \/ Disconnect \/ RepeatRefresh \/ Deliver \/ Restart \/ Done

Spec == Init /\ [][Next]_vars

CodeOnce == redemptions <= 1
RevisionMatches == redemptions = 0 \/ applied = expected + 1
RetiredStaysOut == active = 0 \/ active > retired
NoLateDelivery == ~sentLate
====
