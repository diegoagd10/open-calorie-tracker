---
name: d-pr
description: Use when creating a pull request, drafting or updating its description, or pushing changes to an open PR. Summarize every changed Playwright case as an English pseudocode diff in the PR body.
---

# E2E test changes

Use the same workflow for a direct PR request and for d-implement. For multiple commands follow [composition](../../references/composition.md) first. Follow AGENTS.md. Respect the caller's publication scope. For a draft requested only as text, return the prepared Markdown without publishing.

## Compare the tests

1. Resolve the actual PR base and proposed head. Compare the merge base to that head, including earlier commits on the branch. Use `git diff --find-renames <base>...<head>` and inspect both versions of the specs, fixtures, hooks, helpers and Playwright configuration.
2. Compare the concrete Playwright cases on each side. Use `pnpm exec playwright test --list` in the corresponding checkout when available. Expand loops and parameterized cases to count them. Match by file, nested suites and title, reviewing renames and moves explicitly. Count each case once, regardless of retries. Include affected callers when shared setup or assertions change even if the spec file did not.
3. Classify added, modified and removed cases. Omit unchanged cases. Keep changes to test coverage separate from run results. A listing is not a test run. Only cite verified execution results for the matching head, with a link when available.

## Write the description

Insert one `## E2E test changes` section after the summary, before implementation details. For an existing PR, read its latest body and replace only that section up to the next peer heading. Preserve unrelated content and edits. Keep the section in the description, never in a review comment.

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

Reconcile the diff blocks with the affected cases and totals. Run `node scripts/english-only.ts` with the draft title and description file paths. Include the section in the initial PR body. On later authorized updates, refresh stale content and skip identical writes. Read back the saved description and verify the section appears once, all cases are present and unrelated text is intact. If publication is unavailable, provide the prepared description and explain the blocker.
