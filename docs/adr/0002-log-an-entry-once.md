# Log an entry once with a request id, and the first request wins

When an answer from the API is lost, a client sends a create again: the user presses Add a second time, the browser resends the request on a reset connection, or an MCP agent retries a tool call after a timeout. In food and water logs two identical entries can both be real (two glasses of water), so neither the values nor the time can tell a retry from a second entry. Only the client knows that two requests carry the same intent. Each Add dialog therefore makes one **request id** (`useRequestId`) and sends it with every press, and MCP tools take a `requestId`. The API uses `insertOnce` in `apps/api/src/db/insert-once.ts` to keep one entry per user, entry type and request id. The first request saves the entry. A retry gets the saved entry while it exists.

## Retries after deletion

For 30 days after deletion, a retry with the same user, entry type and request id returns HTTP 410 Gone or an MCP tool error. A client should stop retrying that request. If the user intentionally logs another entry, the client gives it a new request id.

`removeEntry` stores only the user id, entry type, request id and expiry in `deleted_requests` and deletes the entry in one transaction. SQLite measures the 30 days from deletion, regardless of the day the entry was logged. A `BEFORE INSERT` trigger checks the key as part of the insert and ignores a retry while the key is protected. When the insert and the subsequent lookup both return no row, `insertOnce` reports the deletion.

This window covers delayed retries while bounding the number of keys retained. Once the window expires, the same id can create an entry again. Each removal purges expired keys, and deleting an account removes its keys. Entries deleted before this migration have no retained keys.

## Choosing a key

A new create needs one of these, and choosing which is the point of this record:

- **Two identical entries can both be real** (food, water): add `requestColumns()` and `oncePerRequest()` to the table in `schema.ts`, add the trigger for the entry type, use `insertOnce` and `removeEntry`, and send a `requestId` from the dialog.
- **The entry has a natural key** (weight: one per user and day): upsert on that key. No request id is needed.

`formal-verify-log-once` models the Add dialogs and replays the model on the real code. A new way to create an entry has to be added to it.

## Considered Options

- **A time window on the server** (ignore the same user's create for a second). It drops a real second entry inside the window, and it does not catch the retry that matters: the answer is lost and the user presses Add again seconds later. AWS SQS FIFO, the closest documented case, keys its window on an id too.
- **Only disabling Add while a request is pending.** The dialog does this, and it stops a double click. It does not see retries after a lost answer, browser retries, or MCP clients.
- **The last press wins (an `attempt` counter).** This is what we did before. A retry with corrected values replaced the saved ones, but a late request could also change an entry after the page showed it, and the counter added a column, a client counter and a rule to the model. No provider we looked at (Stripe, AWS, Square, the IETF Idempotency-Key draft) does this. We dropped it.
- **An `Idempotency-Key` header and an interceptor that stores responses** (as Stripe does). It keeps services and tables free of request ids, but MCP tools reach the services through one `/mcp` endpoint and would need another path. It also adds a table and an interceptor for two creates.

`docs/research/idempotency-create-requests.md` has the sources.

## Consequences

- If the user corrects the values after an error and presses Add again, the entry keeps the values that were saved first. The dialog closes and the list shows them, and the user edits the entry.
- Migration `0007_drop_entry_attempt` drops the `attempt` column of `food_entries` and `water_entries`.
- A client that sends no request id gets a new entry on every call, as before.
