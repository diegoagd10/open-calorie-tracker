---
name: d-how
description: Help the caller understand the current codebase well enough to reason about a contemplated change. Use only when explicitly invoked.
user-invocable: true
disable-model-invocation: true
---

# How

For multiple commands, follow [composition](../../references/composition.md) first.

Build a usable mental model for an experienced developer who is new to the codebase. The caller's question and intended outcome define what matters. Success means they can explain the relevant behavior and justify which parts would need to change and which would not, without needing to rediscover the answer from the files.

Choose the investigation that best establishes this understanding. Obtain concrete execution evidence for the relevant decisions; use an isolated local experiment, trace, debugger, existing test or other suitable technique as appropriate. State the exact gap if execution is blocked. Do not edit the original checkout, use real credentials, access production or implement the change.

## Deliver a concise, visual explanation

**Map:** Produce a small visual diagram of the relevant system in Mermaid, with ownership boundaries, legible labels, arrows, and a legend distinguishing change, reuse, and uncertainty. Render it to an actual SVG or equivalent visual inside a standalone HTML report, not an ASCII drawing or a raw Mermaid code block. Keep the diagram readable without relying on color alone. Mark the components relevant to the intended change, and the ones that can remain unchanged if evidence supports that distinction. Defer unrelated detail. Introduce only the terms needed to understand the map; define what each denotes and which system owns it before using it consistently.

**Walkthrough:** Pick a concrete analogous case already supported by the code. Follow one meaningful input through its critical boundaries. Show what crosses each boundary, the decision made there, and its output. Explain how that existing case answers the caller's question instead of enumerating source files. Match the component names on the diagram and in the text.

**Evidence:** Include the most relevant observed trace, input/output or test result, with source links adjacent to the claims they support. Distinguish exactly what ran, what was simulated, and what is inferred. Do not substitute unrelated tests for evidence about the relevant boundary.

**Change implications:** Explain the potential change at the level of responsibilities and contracts. For each essential component, say whether it would change, remain unchanged, or require further evidence, and why. Use the existing analogous case to justify the answer. Resolve material questions through investigation rather than leaving the caller an unexplained file-reading list. Do not write an implementation plan or code unless separately asked.

Make the HTML an explorable, self-contained report: a one-screen visual overview, a brief walkthrough, and a compact change-impact or evidence table linked to the diagram. Render and verify it in a browser if available; embed the rendered diagram so the reader does not need external scripts or network access. Keep the prose to what the diagram and tables do not already show. Return a downloadable HTML report for the human and a companion Markdown handoff for another skill. Both describe the same investigation at the same source revision. If you cannot render or attach the HTML, disclose that limitation rather than claiming success.

## Handoff for the next skill

Save a concise, machine-readable-in-practice Markdown document alongside the HTML. Include:

- The original question, intended outcome, inspected repository and exact commit.
- Relevant architecture boundaries, responsibilities, and the terminology used by the report.
- Change-impact findings with explicit status: change, reuse, or verify first. Each condition must be visible in the map and connected to the affected component; do not hide it in phrases like "as applicable".
- Evidence with source file/line references, observed inputs and outputs, and the distinction between executed, simulated, and inferred behavior.
- Open questions with what evidence would resolve them and why they matter.

Make the handoff usable by a fresh session without relying on this conversation. Keep it factual, not an implementation prescription; retain links to relevant code. A downstream skill should recheck the revision and resolve material unknowns before acting. Creating this handoff does not authorize implementation, publishing, or changes; end this stage after explaining and handing off. Offer more detail only on a meaningful remaining uncertainty or when the caller asks. Write both artifacts in English and answer in the caller's language in chat.
