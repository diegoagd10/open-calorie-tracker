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

Read the latest body first. Keep one copy of each applicable section in this order. Preserve unrelated text and reviewer edits, and leave the notice between the `critical-changes` markers to CI, which writes it. Start directly with Why. Write in English using the terms in `GLOSSARY.md` when available. Keep prose to one sentence or a few short bullets per section.

1. `## Why` — Use the request or linked issue to explain the problem, who it affects and the consequence in at most two sentences. Distinguish documented intent from observed effects. Never invent a motivation.
2. `## What changed` — Show the change using the smallest useful visual below. End with the door and blast radius on separate lines.
3. `## Database changes` — Include only for database changes. Describe data effects briefly. For schema changes, include a fenced Mermaid `erDiagram` of the affected tables and immediate neighbors. Show changed columns, PK, FK, UK and actual relationship cardinality using the schema and migrations. Identify additions, removals and renames in prose. Show the prior relationship for a removal. Never invent a relationship for a standalone table.
4. `## E2E test changes` — Keep the pseudocode diff format below, including zero counts.
5. `## Removed tests` — Include only when `node scripts/lost-tests.ts` lists a deleted test or one with fewer checks. Copy the lines it prints and replace each `<reason>` with why the app no longer promises that, such as the decision or the feature that replaces it. The owner decides if each reason holds. A test that fails or gets in the way is no reason to delete it: fix the app or restore the test.
6. `## Verification` — Pair **Before** and **After** for the same action or input. Apply every relevant UI, API and terminal section below. For documentation alone, show a worked example of the revised instructions. Identify simulations. If a baseline was never captured, say so. Never invent evidence or include screenshots of CI checks.

### Show what changed

Use the local [visual guide](../../references/pr-visuals.md) to choose the smallest sketch that answers the reviewer's question. Place it next to a short explanation of the outcome. For APIs show the exact empty response when a missing value and a missing resource differ. Identify the status of each relevant failure.

### Assess rollback and impact

Run `node scripts/pr-door.ts <base> <head>` for the exact proposed commits. Omit the head for local work including untracked migrations. CI displays the migration classification as a check and lists the findings in the job summary. A failed scan is unknown. Never infer safety from it.

Write **Door** · 🔴 One-way door with the operation, affected resource, why reverting code is insufficient and the recovery step for any finding. Also inspect effects outside SQL, such as permanently deleting stored files, sending irreversible external requests or writing data the previous version cannot read. Escalate the assessment for these even when the automated migration scan is clean. Otherwise write **Door** · 🟢 Two-way door and explain why the previous version still works.

Write **Blast Radius** followed by one word naming the affected area, such as `Registration`, `Storage` or `CI`. Add one concrete consequence when useful. Assess scope independently of reversibility. A change that is easy to revert can still affect every user.

### Choose evidence

Group evidence under UI, API and Terminal as applicable. For a change spanning several surfaces, show each one. Put a labeled PNG or short GIF directly in Verification for each affected surface, under its own `### UI`, `### API` or `### Terminal` heading, as described in [Attach evidence](#attach-evidence). Use screenshots for static results and a continuous GIF when timing or order matters. Keep the outcome visible with transcripts and test details collapsed. Name the rejected input and the observed result. For writes show the status and a short response or the changed fields. Choose observations that distinguish the promised behavior, such as two entries in insertion order or an initial value followed by two replacements. Keep extra manual probes separate from the E2E diff.

When new tests ran against an older build, identify the application revision and the test revision separately. State what failed and what already passed. Only claim the scope actually run. Record the final head with the matching result.

### Demonstrate UI behavior

Run the app in a browser with test data. Repeat the same action at the same viewport before and after the change. Show the starting state, the action and the visible result. For example, capture an empty list, add a food and show the new row after reload. Include the affected mobile layout when responsive behavior changes.

Capture a relevant failure too, such as a rejected quantity. Show the message and whether existing data stayed intact. Use paired PNGs for a layout change. For a multi-step flow, embed a short continuous GIF from the first interaction through the result. Check that labels and errors remain readable during playback.

### Demonstrate API behavior

For every changed endpoint, put a readable screenshot or short GIF of real curl commands and replies directly in Verification. Include a collapsed, copyable transcript with the same commands, HTTP statuses and response bodies. Show the method, URL, payload, relevant content type and whether a session was used. Keep the URL and cookie file as named variables. Never print credentials. State which headers were omitted.

Exercise a valid write and read, both signed-out operations for private endpoints, invalid data and unsupported content types where applicable. Use a rejected value different from the stored one so an unintended write would be visible. Read again after rejection. Show the empty response and distinguish it from a missing resource. Tie success and error statuses to their methods in What changed. Label code paths that were not exercised. A passing test count or prose alone cannot establish API behavior.

Keep the before result and identify which revision ran. Report curl observations separately from Playwright assertions. If only documentation changed after capture, verify the diff and identify the tested revision. Repeat the probe after behavior changes.

### Demonstrate terminal behavior

Run the actual command in an isolated workspace. Show the input, command, relevant stdout and stderr, and exit status in a terminal PNG or short GIF. Include a copyable transcript. Exercise a valid input and a rejected input. For commands that write files, show the resulting diff or verify that rejection left the files unchanged.

For an informational check, show both classifications and a genuine execution error. For example, a new table and an altered table can both exit successfully while a missing base must fail. See the [terminal example](../../references/pr-visuals.md#terminal-example).

### Attach evidence

Every surface the change touches needs at least one image that renders inside its Verification section. This is required to open the PR. Media in a chat, a report or a project folder is extra and never replaces it. Never write that images could not be attached. The steps below need only permission to push the PR branch, so they work in cloud sessions. If a capture itself is impossible, resolve that first or ask the owner before opening the PR.

Record with test data outside the checkout. Use PNG or GIF, up to about 1 MB each, because GitHub shows a committed MP4 as a link instead of a player. Exclude secrets and personal information, since the repository and its history are public. Then publish the images from the PR branch:

```bash
mkdir pr-evidence && cp /tmp/evidence/save-water.gif pr-evidence/
git add pr-evidence && git commit -m "Add the images for the pull request"
image_commit=$(git rev-parse HEAD)
git rm -r pr-evidence && git commit -m "Remove the images for the pull request"
git push
```

Link each one by the full hash of the commit that added it, with alternative text that states the outcome:

```md
![Before, the entry disappears. After, it stays as Not saved](https://raw.githubusercontent.com/<owner>/<repo>/<image_commit>/pr-evidence/save-water.gif)
```

GitHub keeps every commit of a PR, so the link survives a squash merge and a deleted branch, while the merged files stay clean. Never link a branch name, rewrite these commits, create a separate evidence branch, or insert a local path, invented URL or expiring CI download. Attachments a person already uploaded through GitHub's editor are fine to keep. Keep logs and reports outside the checkout.

Before calling the PR ready, read the saved description back, request every image URL and confirm status 200 with an image content type. Confirm that each affected surface has its image under its own heading in Verification. `scripts/check-pr-images.ts` fails CI when a page, an API route or a script changes without one. It cannot tell whether the image shows the change, so look at each one.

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

Check the sketch against the actual diff, both risk lines against the affected behavior and the evidence against recorded results. Split setup, actions and checks into separate lines even when they come from a single helper. Reconcile the E2E diff blocks with the affected cases and totals. Run `node scripts/english-only.ts` with the draft title and description file paths. Include the section in the initial PR body. On later authorized updates, refresh stale content and skip identical writes. Read back the saved description. Open every published image and play each GIF. Match UI states, curl exchanges and terminal output to the recorded results, including failures. Check remote asset bytes and Markdown targets. Verify the applicable sections appear once in order, all cases are present and unrelated text is intact. If publication is unavailable, provide the prepared description and explain the blocker.
