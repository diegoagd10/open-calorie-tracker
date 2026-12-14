---- MODULE LogOnce ----
(* One Add dialog, or a family of delegated retries with the same request ID. *)
EXTENDS Naturals, Sequences

CONSTANTS Design, MaxPresses

VARIABLES
  dialog,      (* what the dialog shows *)
  presses,     (* presses of Add, and the values the last one sent *)
  travelling,  (* travelling[p]: the request of press p has not reached the API yet *)
  answering,   (* the API saved the last press, and its answer is on the way *)
  rows,        (* the entries in the database, each as the press whose values it has *)
  list,        (* the entries on the page *)
  listIsTrue,  (* when the dialog closed, the page showed the database *)
  servings,    (* serving sizes created by delegated calls, by request number *)
  deleted,     (* a protected deletion of this request *)
  revoked,     (* the grant was disconnected before the next batch *)
  late         (* a revoked request changed the diary or catalog *)

vars == <<dialog, presses, travelling, answering, rows, list, listIsTrue, servings, deleted, revoked, late>>

Designs == {"RequestId", "InsertEveryPress", "AttemptWins", "LastArrivalWins", "NoReloadOnCancel",
           "ServingEveryTry", "ForgetDelete", "TrustEarlierGrant"}
ASSUME Design \in Designs

Presses == 1..MaxPresses

Init ==
  /\ dialog = "form" /\ presses = 0
  /\ travelling = [p \in Presses |-> FALSE] /\ answering = FALSE
  /\ rows = <<>> /\ list = <<>>
  /\ listIsTrue = TRUE
  /\ servings = <<>> /\ deleted = FALSE /\ revoked = FALSE /\ late = FALSE

Open == dialog \in {"form", "error"}

PressAdd ==
  /\ Open /\ presses < MaxPresses
  /\ dialog' = "sending" /\ presses' = presses + 1
  /\ travelling' = [travelling EXCEPT ![presses + 1] = TRUE]
  /\ UNCHANGED <<answering, rows, list, listIsTrue, servings, deleted, revoked, late>>

(* The INSERT of the API, one SQL statement. In RequestId a retry keeps the row of the first arrival. *)
Save(p) ==
  IF Design = "InsertEveryPress" THEN Append(rows, p)
  ELSE IF rows = <<>> THEN <<p>>
  ELSE IF Design = "LastArrivalWins" THEN <<p>>
  ELSE IF Design = "AttemptWins" /\ p > rows[1] THEN <<p>>
  ELSE rows

Arrive(p) ==
  /\ dialog # "delegated"
  /\ travelling[p]
  /\ travelling' = [travelling EXCEPT ![p] = FALSE]
  /\ rows' = Save(p)
  /\ answering' = (answering \/ (dialog = "sending" /\ p = presses))
  /\ UNCHANGED <<dialog, presses, list, listIsTrue, servings, deleted, revoked, late>>

Arrive1 == MaxPresses >= 1 /\ Arrive(1)
Arrive2 == MaxPresses >= 2 /\ Arrive(2)
Arrive3 == MaxPresses >= 3 /\ Arrive(3)

Close(shown) ==
  /\ dialog' = "closed"
  /\ list' = shown /\ listIsTrue' = (shown = rows)

AnswerArrives ==
  /\ answering /\ answering' = FALSE
  /\ Close(rows)
  /\ UNCHANGED <<presses, travelling, rows, servings, deleted, revoked, late>>

AnswerLost ==
  /\ answering /\ answering' = FALSE
  /\ dialog' = "error"
  /\ UNCHANGED <<presses, travelling, rows, list, listIsTrue, servings, deleted, revoked, late>>

Waiting == dialog = "sending" /\ travelling[presses]

RequestLost ==
  /\ Waiting
  /\ travelling' = [travelling EXCEPT ![presses] = FALSE]
  /\ dialog' = "error"
  /\ UNCHANGED <<presses, answering, rows, list, listIsTrue, servings, deleted, revoked, late>>

(* The page stops waiting, and the request may still reach the API. *)
RequestLate ==
  /\ Waiting
  /\ dialog' = "error"
  /\ UNCHANGED <<presses, travelling, answering, rows, list, listIsTrue, servings, deleted, revoked, late>>

Reloads == Design \notin {"InsertEveryPress", "NoReloadOnCancel"} /\ dialog = "error"

Cancel ==
  /\ Open
  /\ Close(IF Reloads THEN rows ELSE list)
  /\ UNCHANGED <<presses, travelling, answering, rows, servings, deleted, revoked, late>>

(* The actor was resolved before the calls were dispatched. Each one can still arrive. *)
Delegate ==
  /\ dialog = "form" /\ presses = 0
  /\ dialog' = "delegated" /\ presses' = MaxPresses
  /\ travelling' = [p \in Presses |-> TRUE]
  /\ UNCHANGED <<answering, rows, list, listIsTrue, servings, deleted, revoked, late>>

(* A single write transaction covers the request, serving, normalized key and entry. *)
AppendEntry(p) ==
  /\ dialog = "delegated" /\ travelling[p]
  /\ travelling' = [travelling EXCEPT ![p] = FALSE]
  /\ LET permitted == (~revoked \/ Design = "TrustEarlierGrant")
                        /\ (~deleted \/ Design = "ForgetDelete")
         create == permitted /\ rows = <<>>
     IN /\ rows' = IF permitted THEN Save(p) ELSE rows
        /\ servings' = IF create \/ (permitted /\ Design = "ServingEveryTry")
                        THEN Append(servings,p) ELSE servings
        /\ late' = (late \/ (revoked /\ (rows' # rows \/ servings' # servings)))
  /\ UNCHANGED <<dialog, presses, answering, list, listIsTrue, deleted, revoked>>

Append1 == MaxPresses >= 1 /\ AppendEntry(1)
Append2 == MaxPresses >= 2 /\ AppendEntry(2)
Append3 == MaxPresses >= 3 /\ AppendEntry(3)

RemoveEntry ==
  /\ dialog = "delegated" /\ rows # <<>>
  /\ rows' = <<>> /\ deleted' = TRUE
  /\ UNCHANGED <<dialog, presses, travelling, answering, list, listIsTrue, servings, revoked, late>>

Disconnect ==
  /\ dialog = "delegated" /\ ~revoked
  /\ revoked' = TRUE
  /\ UNCHANGED <<dialog, presses, travelling, answering, rows, list, listIsTrue, servings, deleted, late>>

Done == dialog \in {"closed", "delegated"} /\ (\A p \in Presses : ~travelling[p]) /\ UNCHANGED vars

Next ==
  \/ PressAdd \/ Arrive1 \/ Arrive2 \/ Arrive3
  \/ AnswerArrives \/ AnswerLost \/ RequestLost \/ RequestLate \/ Cancel \/ Done
  \/ Delegate \/ Append1 \/ Append2 \/ Append3 \/ RemoveEntry \/ Disconnect

Spec == Init /\ [][Next]_vars

OneEntry == Len(rows) <= 1
ListIsTrue == listIsTrue
ShownStays == dialog = "closed" /\ list # <<>> => rows = list
OneServing == dialog = "delegated" =>
    (Len(servings) <= 1 /\ (deleted \/ servings = rows))
NoResurrection == deleted => rows = <<>>
RevocationHolds == ~late
====
