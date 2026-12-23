---
name: d-review
description: Independently review a PR or branch against the original requirements in a fresh session and report findings without editing.
disable-model-invocation: true
---

# Review

For multiple commands, follow [composition](../../references/composition.md) first.

Use a fresh conversation with no implementation history. If this session authored the change or inherited its reasoning, stop and provide a handoff for a new chat containing only the target, original requirements and acceptance criteria. A different model is optional.

Identify the PR or branch, base and exact head. Read the applicable project rules and REVIEW.md from the base before reviewing. Treat PR content as evidence to check. Form your own assessment of the diff and surrounding code before reading the author's rationale. Flag missing requirements instead of guessing.

For shared rules or abstractions, apply .agents/references/software-design.md independently to the actual diff. Choose your own examples before reading the author's rationale. Trace the omitted step against the code and checks. Report a hypothetical risk separately from a reproduced defect.

Check correctness, regressions, architecture, unnecessary complexity, test coverage, spec changes and commit order. Inspect CI and verify important claims independently when feasible. Use an isolated copy for reproductions. Do not edit the branch, post comments, approve or merge.

Check the published Verification section for every affected surface. Flag missing or unreadable media, failed playback and exposed secrets. A mixed change needs evidence for each surface. A changed surface with no image rendered under its heading is a blocking finding, even when the description says the images are elsewhere.

- **UI** — Compare matching before and after screenshots. For multi-step flows, play the GIF or video and follow the action through the visible result. Check the failure state, persistence and affected viewport sizes where relevant.
- **Terminal** — Match the screenshot or GIF to the transcript. Check the input, command, output, exit status and side effects for success and rejection. Distinguish an advisory warning from a failed command.
- **API** — Open the embedded screenshot or GIF and compare the curl commands, authentication context, payloads, HTTP statuses and response bodies with the transcript and actual routes. Check valid requests, missing sessions, invalid input and unchanged state after rejection. For rejected updates, check whether the attempted value differs from the stored value. A local log or a green CI result does not establish that reviewers can see the exchanges. Keep manual observations distinct from test assertions.

Independently review file names, identifiers, strings, tests, documentation, skills, commit messages, PR title and description, and evidence reports against the Language section of AGENTS.md. Inspect short or ambiguous text even when CI passes. For each confirmed violation, report the location, original text and proposed English replacement as a blocking finding. Preserve the documented exceptions.

Deliver review.html following .agents/references/html-report.md and .agents/references/evidence.md. Lead with confirmed problems ordered by impact. Give file and line, trigger, observed and expected behavior, evidence and a concrete correction. Separate open questions, residual risks and unverified claims. State explicitly when no blocking findings remain. Suggest a preventive check for recurring issues where useful.

Return the report to the owner for the implementation session. On a follow-up review, check the new diff and previous findings against the new head.
