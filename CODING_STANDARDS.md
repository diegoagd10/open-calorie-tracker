# Coding standards

Judgement calls for review. `pnpm check` enforces everything mechanical, such as the comment ban and the order of case ids in tests.

## Domain language

Identifiers, types, test names and API fields use the terms in `GLOSSARY.md`, never a word it lists under _Avoid_. For example, a variable that holds how many servings were eaten is `quantity`, not `servings`.

UI copy is written for the user and can use plain words, such as the "More servings" button. When a new term comes up in review, add it to `GLOSSARY.md` in the same change.
