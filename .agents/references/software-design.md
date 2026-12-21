# Design for the next change

Choose a frequent extension of the feature and a less common exception. Ground both in the requirements or existing usage. Label assumptions about frequency.

Show the smallest change a developer would make in each case. Name the files, calls and decisions they must know, repeat or remember. For the frequent case, omit one easy-to-miss step. What actually happens? Which existing check would catch it, if any?

Show how the common behavior could happen automatically with only exceptions declared explicitly. Preserve existing guarantees. If a manual step remains necessary, explain why and how to detect its omission. A shared helper still requires someone to remember to call it.

Include the two examples and the omission result in the stage report. Distinguish observed behavior from predictions. Prefer a focused check for a demonstrated failure over a new convention.
