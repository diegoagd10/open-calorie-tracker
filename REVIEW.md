# Review priorities

Focus on changes introduced by the PR. Start with the owner's requirements and observable behavior. Prioritize regressions, incorrect results and missing guarantees over design preferences.

## Design and maintenance

- For a shared rule or abstraction, use [Design for the next change](.agents/references/software-design.md) from the base revision. Check whether the common extension gets the intended behavior by default, what an exception costs and what catches an omitted step.
- Trace one decision across its callers. Flag unrelated modules that must know the same implementation detail or change together for one requirement. Show the files and the consequence of updating only one. Preserve independent checks that serve different purposes.
- Prefer the simplest design that preserves the required guarantees. Recommend an abstraction only when you can show what its callers no longer need to know or repeat.
- Check framework assumptions against the installed Next.js version and its local guides. Before recommending a built-in feature or existing library over custom code, show that it meets the requirements and reduces maintenance after accounting for dependencies and deployment constraints.

## Tests and prevention

- Check that Playwright specs exercise user-visible or HTTP behavior, including relevant failure cases. Flag assertions that depend on incidental implementation details, mirror the production decision or were weakened to make the change pass.
- For a recurring mistake, identify the smallest reliable prevention. Prefer a safe default, a focused end-to-end scenario for behavior or an architecture check for a structural rule. Explain which mistake it would catch and which legitimate case must still pass.

## Findings

Cite the changed location, trigger, expected and actual behavior, impact and supporting evidence. Separate reproduced defects from predictions and open questions. Skip formatting and style already covered by tooling, personal preferences and speculative future requirements. If there is no actionable issue, say so.
