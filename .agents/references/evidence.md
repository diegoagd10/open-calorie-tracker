# Evidence

Use test data. Exclude secrets, personal information and unrelated screen content. Keep artifacts outside the checkout. Identify the command, environment, expected and observed result for each case.

- For TDD, capture the runner showing the intended assertion failing before implementation and the same scenario passing afterward. Keep the test name visible. A setup failure is not red evidence. Never recreate a missing before state after the fact.
- For checks, show the rejection of an invalid example and acceptance of a valid one in an isolated copy. For visual changes, capture matching before and after views.
- For a multi-step user journey, record one continuous video from the starting state through the requested actions and final outcome. Verify the saved video plays. Use screenshots for individual states.
- For APIs, include the request, status and relevant response, including negative cases. For experiments include inputs, measurements and limitations.

Preserve actual output. Label any omitted, blocked or unrecorded step. A passing CI result alone cannot establish the order of local edits.
