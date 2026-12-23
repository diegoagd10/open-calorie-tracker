# Visuals for What changed

Choose one view based on what the reviewer needs to understand. Keep only the context needed to see who owns the change and when it happens.

| Reviewer question                | View                                                       |
| -------------------------------- | ---------------------------------------------------------- |
| Which decision or state changed? | Pseudocode with the relevant condition and outcome         |
| What runs first?                 | Call tree in execution order                               |
| Which component owns the state?  | Component tree showing the state and its consumers         |
| Where did a responsibility move? | Shallow file tree with a short role for each affected path |
| How do components interact?      | Mermaid sequence diagram with the relevant messages        |

Use a fenced `diff` when the surrounding structure already exists. For example, a reviewer checking when a migration gets flagged can see the new decision in context.

```diff
 scan migration
   record new tables
+  flag a unique index unless its table was created in this change
   report findings
```

Show the whole sketch when most of it is new or an omission would hide a dependency. Add another visual only if it answers a different question. Keep schema diagrams in Database changes.

## Terminal example

The migration scanner reports risk without blocking the command. Both classifications exit with status 0. An unknown base exits with status 1. This example used synthetic migrations in a temporary Git repository. The error output shows the first line of stderr and omits the Node stack trace.

![Terminal showing a new table, an altered table and an invalid base](pr-terminal.png)

<details>
<summary>Terminal transcript</summary>

```text
$ echo 'CREATE TABLE food (id INTEGER);' > drizzle/demo.sql
$ node scripts/pr-door.ts HEAD
## 🟢 Two-way door
No risky migration detected. Review external side effects separately.
exit 0

$ echo 'ALTER TABLE user ADD goal INTEGER;' > drizzle/demo.sql
$ node scripts/pr-door.ts HEAD
## 🔴 One-way door
- drizzle/demo.sql:1 · ALTER
Review recovery before merging.
exit 0

$ node scripts/pr-door.ts missing-demo-base HEAD
fatal: Not a valid object name missing-demo-base
exit 1
```

</details>
