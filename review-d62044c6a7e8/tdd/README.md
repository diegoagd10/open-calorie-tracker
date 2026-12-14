# Recorder checks

Run `node --test .claude/skills/verify-open-calorie-tracker/proof.spec.ts` from each revision in this order. Each log has a matching SHA file. Chromium must be installed for the screenshot test.

| Revision | Result | Observation |
| --- | --- | --- |
| 1084098 | Both fail | A synthetic marker reaches the transcript and the screenshot command accepts the login page. |
| dfce976 | Both pass | The recorder rejects credential screens and keeps the marker out of the transcript. A live login also exposed a hidden input that blocked the diary. |
| 5b7fad4 | One fails | The browser test now keeps a hidden password field on the diary, just as Next does. |
| d62044c | Both pass | The recorder permits the diary and still rejects a visible password or key. |

The tests exercise the transcript on disk and a real Chromium browser. A separate live run uses the seeded OCT instance. Its marker and capture checks are in [the live report](../after/canary.json).
