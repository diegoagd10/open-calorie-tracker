---
name: lab-research
description: Investigate a technical question in this project's context and deliver a decision brief without building anything.
disable-model-invocation: true
---

# Research

Identify the decision the owner needs to make. Read relevant project files and constraints. Check current primary sources against the versions in use. Cite the actual sources and distinguish documented behavior, observations in this checkout, assumptions and open questions.

Explain how the mechanism works, where it fits, viable alternatives, dependencies, risks and what would change your recommendation. Include a diagram when it clarifies a flow. For a single uncertain path, map the work into stages and flag estimates that need measurement.

Keep the checkout read-only. The only output of this stage is the report. Do not write or run experimental code, install packages, commit or open a PR.

Deliver research.html following .agents/references/html-report.md. End with a recommendation and the questions worth testing. Stop here unless the owner explicitly requested both research and prototyping in this task.

For a combined request, finish the report first. Then read .agents/skills/lab-prototype/SKILL.md and follow it using the report as input. Keep both reports available. In a later session the owner can pass research.html directly to lab-prototype.
