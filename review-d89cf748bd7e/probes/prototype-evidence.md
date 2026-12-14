# Client metadata rehearsals

Before implementation the generic Better Auth 1.7.30 issuer exchanged a synthetic refresh assertion whose audience was only the issuer. The strict hook rehearsal rejected it. See `lab/experiment.json` and `lab/hook.json`. OCT requires the audience to match the individual endpoint, then the SDK checks the signature, identity, validity and one-time identifier.

The first implementation reached the two concurrent cold-start authorizations and returned 500 twice. In isolated in-memory SQLite the SDK coalesced the network fetch, but attempted to persist the client twice in overlapping transactions. A separate synthetic reproduction reported `TRANSACTION_ACTIVE`. OCT now shares one pending resolution per profile through registration and clears that entry on either success or failure.

The public metadata summary is from the earlier read-only rehearsal. The clean application checks use synthetic local documents and keys. The private SDK decision exercise creates only a technical subject and does not simulate a real owner decision in the hosted products. Human consent, hosted connector interoperability and public deployment are outside this proof.
