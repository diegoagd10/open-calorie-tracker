---
name: d-prototype
description: Build isolated experiments to compare viable solutions or estimate the work for one uncertain approach.
disable-model-invocation: true
---

# Prototype

For multiple commands, follow [composition](../../references/composition.md) first.

Identify the decision, constraints and observable result that would change the recommendation. Use supplied research when available. Inspect relevant local evidence and propose alternatives autonomously. For a single integration, exercise the riskiest dependency and estimate effort ranges with assumptions, phases and remaining risks.

Use synthetic data in a disposable directory outside the checkout. Keep code, dependencies and outputs there. Run the real variants where feasible. If blocked, try a smaller real experiment, then an executable simulation. Use a conceptual comparison only after explaining why execution failed and which claims remain untested.

Load only relevant methods and combine them as needed.

- Layout, interaction or information design — [visual](playbooks/visual.md).
- Algorithms, scripts, performance or resource limits — [measurement](playbooks/measurement.md).
- Architecture, queues, concurrency or recovery — [systems](playbooks/systems.md).
- Reusable rules or abstractions — [design for change](../../references/software-design.md).

For other questions, state a falsifiable hypothesis, run the smallest distinguishing probe and challenge it with counterexamples. Apply the same inputs, failure cases and success criteria to alternatives. Explain exclusions. Preserve [evidence](../../references/evidence.md) and label measured, simulated, estimated, inferred and unknown claims separately.

Deliver runnable files, data generation and replay commands alongside prototype.html using [HTML reports](../../references/html-report.md). Include tradeoffs, rejected alternatives and the next decision. Report inconclusive results when appropriate. Stop before product implementation or publication.
