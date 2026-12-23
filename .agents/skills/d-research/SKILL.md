---
name: d-research
description: Investigate a technical question in this project's context and deliver a decision brief without building anything.
disable-model-invocation: true
---

# Research

Finish the research brief before reading any later guide. For multiple commands, follow [composition](../../references/composition.md) first.

Identify the decision the owner needs to make. Read relevant project files and constraints. Check current primary sources against the versions in use. Cite the actual sources and distinguish documented behavior, observations in this checkout, assumptions and open questions.

Explain how the mechanism works, where it fits, viable alternatives, dependencies, risks and what would change your recommendation. Include a diagram when it clarifies a flow. For a single uncertain path, map the work into stages and flag estimates that need measurement.

Keep the checkout read-only. The only output of this stage is the report. Do not write or run experimental code, install packages, commit or open a PR.

Deliver research.html following .agents/references/html-report.md. End with a recommendation and the questions worth testing.
