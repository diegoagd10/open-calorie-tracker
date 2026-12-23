---
name: d-pr
description: Use when creating a pull request, drafting or updating its description, or pushing changes to an open PR. Summarize every changed Playwright case as an English pseudocode diff in the PR body.
---

# Pull request descriptions

Use the same workflow for a direct PR request and for d-implement. For multiple commands follow [composition](../../references/composition.md) first. Follow AGENTS.md. Respect the caller's publication scope. For a draft requested only as text, return the prepared Markdown without publishing.

## Compare the tests

1. Resolve the actual PR base and proposed head. Compare the merge base to that head, including earlier commits on the branch. Use `git diff --find-renames <base>...<head>` and inspect both versions of the specs, fixtures, hooks, helpers and Playwright configuration.
2. Compare the concrete Playwright cases on each side. Use `pnpm exec playwright test --list` in the corresponding checkout when available. Expand loops and parameterized cases to count them. Match by file, nested suites and title, reviewing renames and moves explicitly. Count each case once, regardless of retries. Include affected callers when shared setup or assertions change even if the spec file did not.
3. Classify added, modified and removed cases. Omit unchanged cases. Keep changes to test coverage separate from run results. A listing is not a test run. Only cite verified execution results for the matching head, with a link when available.

## Write the description

Read the latest body first. Keep one copy of each applicable section in this order. Preserve unrelated text and reviewer edits. Start directly with Why. Write in English using the terms in `GLOSSARY.md` when available. Keep prose to one sentence or a few short bullets per section.

1. `## Why` — Use the request or linked issue to explain the problem, who it affects and the consequence in at most two sentences. Distinguish documented intent from observed effects. Never invent a motivation.
2. `## What changed` — Show the change using the smallest useful visual below. End with the door and blast radius on separate lines.
3. `## Database changes` — Include only for database changes. Describe data effects briefly. For schema changes, include a fenced Mermaid `erDiagram` of the affected tables and immediate neighbors. Show changed columns, PK, FK, UK and actual relationship cardinality using the schema and migrations. Identify additions, removals and renames in prose. Show the prior relationship for a removal. Never invent a relationship for a standalone table.
4. `## E2E test changes` — Keep the pseudocode diff format below, including zero counts.
5. `## Verification` — Pair **Before** and **After** for the same action or input. Use matching screenshots or a short GIF for visual behavior. For APIs include the curl evidence below. For other changes show concrete output or the same failing and passing test in brief pseudocode. Identify simulations. If a baseline was never captured, say so. Never invent evidence or include screenshots of CI checks.

### Show what changed

Adapt the [show-me guidance](https://github.com/humanlayer/skills/blob/main/plugins/show-me/skills/show-me/SKILL.md) to the question the reviewer needs to answer. Put the visual next to a short explanation of the outcome. Keep only the context needed to understand ownership and order. For APIs show the exact empty response when a missing value and a missing resource differ. Identify the status of each relevant failure.

- Show decisions and state transitions as pseudocode, execution order as a call tree and UI structure as a component tree.
- Use a shallow file tree for changes in responsibility or a Mermaid sequence diagram for interactions across components. Leave schema details to Database changes.
- When the surrounding structure already exists, use a fenced `diff` of the relevant sketch. Show the full block when most of it is new or an omission would hide a dependency. Add another visual only if it answers a different question.

### Assess rollback and impact

Run `node scripts/pr-door.ts <base> <head>` for the exact proposed commits. Omit the head for local work including untracked migrations. CI displays the migration classification as a check and lists the findings in the job summary. A failed scan is unknown. Never infer safety from it.

Write **Door** · 🔴 One-way door with the operation, affected resource, why reverting code is insufficient and the recovery step for any finding. Also inspect effects outside SQL, such as permanently deleting stored files, sending irreversible external requests or writing data the previous version cannot read. Escalate the assessment for these even when the automated migration scan is clean. Otherwise write **Door** · 🟢 Two-way door and explain why the previous version still works.

Write **Blast Radius** followed by one word naming the affected area, such as `Registration`, `Storage` or `CI`. Add one concrete consequence when useful. Assess scope independently of reversibility. A change that is easy to revert can still affect every user.

### Choose evidence

Make Verification readable with the test details collapsed. Name the rejected input and the observed result. For writes show the status and a short response or the changed fields. Choose observations that distinguish the promised behavior, such as two entries in insertion order or an initial value followed by two replacements. Keep extra manual probes separate from the E2E diff.

When new tests ran against an older build, identify the application revision and the test revision separately. State what failed and what already passed. Only claim the scope actually run. Record the final head with the matching result.

### Demonstrate API behavior

For every changed endpoint, put a readable screenshot or short GIF of real curl commands and replies directly in Verification. Include a collapsed, copyable transcript with the same commands, HTTP statuses and response bodies. Show the method, URL, payload, relevant content type and whether a session was used. Keep the URL and cookie file as named variables. Never print credentials. State which headers were omitted.

Exercise a valid write and read, both signed-out operations for private endpoints, invalid data and unsupported content types where applicable. Use a rejected value different from the stored one so an unintended write would be visible. Read again after rejection. Show the empty response and distinguish it from a missing resource. Tie success and error statuses to their methods in What changed. Label code paths that were not exercised. A passing test count or prose alone cannot establish API behavior.

Keep the before result and identify which revision ran. Report curl observations separately from Playwright assertions. If only documentation changed after capture, verify the diff and identify the tested revision. Repeat the probe after behavior changes.

### Attach evidence

Use test data and keep media outside the checkout. In the GitHub description editor drop a small PNG or GIF, wait for the attachment URL and retain the generated Markdown. Verify the saved preview and reviewer access. Reuse working attachments on edits. Never create an evidence branch. If native upload is unavailable and the scope permits versioned API documentation, use a small sanitized example image on the existing PR branch, pinned to the exact commit. Keep logs and reports outside the checkout. Otherwise deliver the image separately and flag verification as incomplete. Never insert a local path, invented URL or expiring CI download as an inline image.

### E2E test changes

Replace only the E2E section up to the next peer heading when refreshing test coverage. Keep it in the description, never in a review comment.

Start with all three counts. When there are no changes, write **0 added · 0 modified · 0 removed** and stop the section there. Otherwise use one collapsed GitHub details block per file, sorted by path. Nest another block for each actual `test.describe` in source order, preserving its exact title and depth. Leave top-level tests directly under the file. Use the old location for deleted cases. Show file change counts and suite case counts.

Write one fenced `diff` block per test in English, using its exact title. When a loop generates several cases with the same change, write one block for all of them: keep the parameter in the title as `<path>` and list its values in a `cases` line under it. The counts still include every generated case. Summarize setup, flow and assertions in indented pseudocode, one action or check per line. Resolve inherited setup and helper calls into concrete states, actions and expected outcomes. Distinguish simulated failures from real responses. Preserve relevant values, negative checks and ordering. Avoid selectors and fixture plumbing. Describe only what the test actually checks.

Prefix every line of an added case with `+` and every line of a removed case with `-`. For a modified case, keep unchanged context with a leading space and show removed lines immediately before their replacements. Use blank lines around fenced blocks and nested details so GitHub renders the diff.

## Example

## E2E test changes

**1 added · 1 modified · 0 removed**

<details>
<summary><code>e2e/hello.spec.ts</code> · 1 added · 1 modified</summary>

```diff
 test "the home page shows the message it gets from the API"
-  setup   signed out
+  setup   sign in with passkey → "/" · "Hello, world!"
   flow    open("/")
   assert  h1 = "Hello, world!"
```

```diff
+test "the hello API answers 401 without a session"
+  setup   existing account · signed out
+  flow    GET /api/hello
+  assert  status = 401
```

</details>

## Verify

Check the sketch against the actual diff, both risk lines against the affected behavior and the evidence against recorded results. Split setup, actions and checks into separate lines even when they come from a single helper. Reconcile the E2E diff blocks with the affected cases and totals. Run `node scripts/english-only.ts` with the draft title and description file paths. Include the section in the initial PR body. On later authorized updates, refresh stale content and skip identical writes. Read back the saved description. Inspect the embedded image and compare it with the recorded exchanges, including failures. Check the remote asset bytes and Markdown target. Verify the applicable sections appear once in order, all cases are present and unrelated text is intact. If publication is unavailable, provide the prepared description and explain the blocker.
