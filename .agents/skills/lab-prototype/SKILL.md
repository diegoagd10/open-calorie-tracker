---
name: lab-prototype
description: Build isolated experiments to compare viable solutions or estimate the work for one uncertain approach.
disable-model-invocation: true
---

# Prototype

Use the owner's objective and any supplied research report. When both stages were explicitly requested and research is still pending, complete lab-research first. Run each stage once. A standalone prototype needs no separate research report.

State the question, success criteria and constraints before testing. Use a disposable directory outside the checkout with synthetic data. Keep code, dependencies and outputs there. Never change the target repo, publish a PR or promote a demo into the app.

When evaluating a reusable design, follow .agents/references/software-design.md. Exercise the same frequent extension, exception and omitted step in each prototype. Show the minimal usage and compare the consequences.

- For competing solutions, build each viable alternative in isolation. Use the same inputs, failure cases and measures. Explain exclusions. Independent agents can help if authorized and useful. Give them the same objective without the other proposals.
- For a single uncertain approach, build the smallest working experiment that exposes the hard parts. Map phases, dependencies, risks and effort ranges. State what the estimates assume.

Run the experiments and challenge the results with relevant failures and boundary cases. Record reproducible commands and real results following .agents/references/evidence.md. Distinguish simulations from production guarantees. If execution is blocked, identify the missing evidence.

Deliver prototype.html following .agents/references/html-report.md. Include a comparison when applicable, the evidence, a recommendation, reasons for rejecting alternatives and the next decision. Make the probes available separately. Stop before product implementation.
