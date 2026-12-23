---- MODULE SaveOnce ----
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Design, MaxRequests, MaxRestarts

VARIABLES arrived, sender, request, answer, memory, created, deleted, restarts

vars == <<arrived, sender, request, answer, memory, created, deleted, restarts>>

Designs == {"AnswerOnce", "NoMemory", "RememberWhenDone", "KeyWithoutUser",
            "LookForTheEntry", "AnswerTheRetry"}
ASSUME Design \in Designs

Requests == 1..MaxRequests
Owner == 1
Other == 2
Users == {Owner, Other}

Init ==
  /\ arrived = 0
  /\ sender = [p \in Requests |-> 0]
  /\ request = [p \in Requests |-> "none"]
  /\ answer = [p \in Requests |-> 0]
  /\ memory = [k \in Users |-> 0]
  /\ created = <<>>
  /\ deleted = [p \in Requests |-> FALSE]
  /\ restarts = 0

Created == {created[i] : i \in 1..Len(created)}
Entries(u) == {p \in Created : sender[p] = u /\ ~deleted[p]}

Key(u) == IF Design = "KeyWithoutUser" THEN Owner ELSE u

Known(u) ==
  IF Design = "LookForTheEntry"
    THEN IF Entries(u) = {} THEN 0 ELSE CHOOSE p \in Entries(u) : TRUE
    ELSE memory[Key(u)]

Reply(p, first) == IF Design = "AnswerTheRetry" THEN p ELSE answer[first]

Arrive(u) ==
  /\ LET p == arrived + 1
         first == Known(u)
     IN /\ arrived' = p
        /\ sender' = [sender EXCEPT ![p] = u]
        /\ IF first = 0
             THEN /\ request' = [request EXCEPT ![p] = "running"]
                  /\ answer' = answer
                  /\ memory' = IF Design \in {"AnswerOnce", "KeyWithoutUser", "AnswerTheRetry"}
                                 THEN [memory EXCEPT ![Key(u)] = p] ELSE memory
             ELSE /\ request' = [request EXCEPT ![p] =
                       IF request[first] = "running" THEN "waiting" ELSE "answered"]
                  /\ answer' = IF request[first] = "running" THEN answer
                                 ELSE [answer EXCEPT ![p] = Reply(p, first)]
                  /\ memory' = memory
  /\ UNCHANGED <<created, deleted, restarts>>

ArriveOwner == arrived < MaxRequests /\ Arrive(Owner)
ArriveOther == arrived \in 1..(MaxRequests - 1) /\ Arrive(Other)

Finished(p) ==
  {q \in Requests : q = p \/ (request[q] = "waiting" /\ Key(sender[q]) = Key(sender[p]))}

Save(p) ==
  /\ request[p] = "running"
  /\ LET found == IF Design = "LookForTheEntry" THEN Known(sender[p]) ELSE 0
         entry == IF found = 0 THEN p ELSE found
     IN /\ created' = IF found = 0 THEN Append(created, p) ELSE created
        /\ answer' = [q \in Requests |->
             IF q \notin Finished(p) THEN answer[q]
             ELSE IF Design = "AnswerTheRetry" THEN q ELSE entry]
  /\ request' = [q \in Requests |-> IF q \in Finished(p) THEN "answered" ELSE request[q]]
  /\ memory' = IF Design = "RememberWhenDone"
                 THEN [memory EXCEPT ![sender[p]] = p] ELSE memory
  /\ UNCHANGED <<arrived, sender, deleted, restarts>>

Refuse(p) ==
  /\ request[p] = "running"
  /\ request' = [q \in Requests |-> IF q \in Finished(p) THEN "refused" ELSE request[q]]
  /\ memory' = [k \in Users |-> IF memory[k] = p THEN 0 ELSE memory[k]]
  /\ UNCHANGED <<arrived, sender, answer, created, deleted, restarts>>

Delete(u) ==
  /\ deleted' = [p \in Requests |-> deleted[p] \/ p \in Entries(u)]
  /\ UNCHANGED <<arrived, sender, request, answer, memory, created, restarts>>

Restart ==
  /\ restarts < MaxRestarts /\ arrived > 0
  /\ restarts' = restarts + 1
  /\ memory' = [k \in Users |-> 0]
  /\ request' = [p \in Requests |->
       IF request[p] \in {"running", "waiting"} THEN "lost" ELSE request[p]]
  /\ UNCHANGED <<arrived, sender, answer, created, deleted>>

Save1 == 1 \in Requests /\ Save(1)
Save2 == 2 \in Requests /\ Save(2)
Save3 == 3 \in Requests /\ Save(3)
Save4 == 4 \in Requests /\ Save(4)
Refuse1 == 1 \in Requests /\ Refuse(1)
Refuse2 == 2 \in Requests /\ Refuse(2)
Refuse3 == 3 \in Requests /\ Refuse(3)
Refuse4 == 4 \in Requests /\ Refuse(4)
DeleteOwner == Entries(Owner) # {} /\ Delete(Owner)
DeleteOther == Entries(Other) # {} /\ Delete(Other)

Next ==
  \/ ArriveOwner \/ ArriveOther
  \/ Save1 \/ Save2 \/ Save3 \/ Save4
  \/ Refuse1 \/ Refuse2 \/ Refuse3 \/ Refuse4
  \/ DeleteOwner \/ DeleteOther
  \/ Restart

Spec == Init /\ [][Next]_vars

OneEntry == \A u \in Users : Cardinality({p \in Created : sender[p] = u}) <= 1
SameAnswer ==
  \A p, q \in Requests :
    request[p] = "answered" /\ request[q] = "answered" /\ sender[p] = sender[q]
      => answer[p] = answer[q]
NoResurrection ==
  \A u \in Users : (\E p \in Created : sender[p] = u /\ deleted[p]) => Entries(u) = {}
UsersApart ==
  \A p \in Requests : request[p] = "answered" => sender[answer[p]] = sender[p]
====
