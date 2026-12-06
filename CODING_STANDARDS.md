# Coding standards

Judgement calls for review. `pnpm check` enforces everything mechanical, such as the comment ban, the order of case ids in tests, and unambiguous avoided terms in `GLOSSARY.md`.

## Domain language

Identifiers, types, test names and API fields use the terms in `GLOSSARY.md`, never a word it lists under _Avoid_. `glossary/no-avoided-terms` enforces unambiguous avoided terms automatically; reviewers still check context-dependent homonyms (`unit`, `amount`, `attempt`) where the word is valid in another domain (measurement units, water amount, login attempts).

UI copy is written for the user and can use plain words, such as the "More servings" button. When a new term comes up in review, add it to `GLOSSARY.md` in the same change.
